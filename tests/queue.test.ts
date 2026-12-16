import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomUUID} from 'node:crypto';
import {PGlite} from '@electric-sql/pglite';
import {Pool} from 'pg';
import type {DB} from '../lib/db';
import {Fault,admission,estimates,join,loadTicket,membership,mutate,salon,state,ticketAction,type Action,type Actor} from '../lib/queue';
import {configure,metrics} from '../lib/settings';
import {forecast,type Chair,type Sample,type Service,type Ticket} from '../lib/eta';
import {chairs,other,provision,services,sid,users} from './fixture';
process.env.APP_SECRET='50'.repeat(32);
const guest:Actor={role:'guest',id:'browser'};
const fault=(code:string)=>(error:unknown)=>error instanceof Fault&&error.code===code;

test('clean migration, tenant roles, mixed queue, lifecycle, replay and timing history',async t=>{
 const native=process.env.QUEUELESS_TEST_DATABASE;
 const memory=native?null:new PGlite();
 const pool=native?new Pool({connectionString:native}):null;
 const db=(pool??memory) as unknown as DB;
 async function atomic<T>(fn:(db:DB)=>Promise<T>){
   if(memory)return memory.transaction(async tx=>fn(tx as unknown as DB));
   const client=await pool!.connect();
   try {await client.query('begin');const value=await fn(client);await client.query('commit');return value}
   catch(error){await client.query('rollback');throw error}
   finally{client.release()}
 }
 try {
   await provision(db,sql=>memory?memory.exec(sql):db.query(sql));
   const member=(index:number)=>membership(db,sid,users[index]);
   const owner=await member(0);
   const write=<T>(fn:(tx:DB,s:Awaited<ReturnType<typeof salon>>)=>Promise<T>)=>atomic(async tx=>fn(tx,await salon(tx,sid,'id',true)));
   const admit=(actor:Actor,channel:string,ids:string[],key=randomUUID())=>write((tx,s)=>mutate(tx,s,actor,'join',key,{ids,channel},()=>join(tx,s,actor,channel,ids)));
   const action=(actor:Actor,id:string,body:Action,key=randomUUID())=>write(async(tx,s)=>mutate(tx,s,actor,'ticket:'+id,key,body,async()=>ticketAction(tx,s,actor,await loadTicket(tx,id),body)));
   await t.test('foundation initializes an open salon and enforces membership and RLS',async()=>{
     assert.equal(owner.role,'owner');
     for(const i of [1,2,3])await assert.rejects(member(i),fault('access_denied'));
     await assert.rejects(membership(db,other,owner.id),fault('access_denied'));
     await assert.rejects(membership(db,sid,null),fault('sign_in_required'));
     await assert.rejects(atomic(async tx=>{await tx.query('set local role authenticated');await tx.query('select * from tickets')}),/permission denied/);
     await assert.rejects(db.query('insert into barber_skills values($1,$2,$3)',[other,chairs[0],services[0]]),/foreign key/);
     const s=await salon(db,sid,'id');assert.equal(admission(s,await state(db,sid),'qr'),null);
   });
   const replayKey=randomUUID();
   const qr=await admit(guest,'qr',[services[0]],replayKey);
   const walk=await admit(owner,'walk-in',[services[1]]);
   const remote=await admit(guest,'remote',[services[0],services[1]]);
   await t.test('admissions share one sequence and replay the private result once',async()=>{
     assert.deepEqual([qr.code,walk.code,remote.code],['Q001','Q002','Q003']);
     assert.equal(walk.tracking,null);
     assert.ok(qr.tracking && qr.tracking.length>=22);
     assert.deepEqual(await admit(guest,'qr',[services[0]],replayKey),qr);
     await assert.rejects(admit(guest,'qr',[services[1]],replayKey),fault('key_reused'));
     assert.equal((await state(db,sid)).queue.length,3);
     await write((tx,s)=>configure(tx,s,{kind:'salon',name:s.name,name_hi:s.name_hi,timezone:s.timezone,capacity:100,
       remote_limit:30,grace_minutes:5,remote:true,paused:true}));
     await assert.rejects(admit(guest,'qr',[services[0]]),fault('paused'));
     const extra=await admit(owner,'walk-in',[services[0]]);
     await action(owner,extra.id,{action:'cancel',version:1});
   });
   await t.test('compatible dispatch, version conflict, add-on and a whole-visit sample',async()=>{
     await action(guest,remote.id,{action:'edit',version:1,services:[services[0],services[2]]});
     assert.equal((await loadTicket(db,remote.id)).sequence.toString(),'3');
     await assert.rejects(action(owner,qr.id,{action:'start',version:1,barber:chairs[1]}),fault('not_next_eligible'));
     await assert.rejects(action(guest,qr.id,{action:'start',version:1,barber:chairs[0]}),fault('access_denied'));
     const next=()=>action(owner,qr.id,{action:'start',version:1,barber:chairs[0]});
     if(pool){
       const results=await Promise.allSettled([next(),next(),action(owner,walk.id,{action:'start',version:1,barber:chairs[1]})]);
       assert.equal(results.filter(r=>r.status==='fulfilled').length,2);
       assert.equal(results.filter(r=>r.status==='rejected'&&fault('stale_version')(r.reason)).length,1);
     }else{
       await next();await assert.rejects(next(),fault('stale_version'));await action(owner,walk.id,{action:'start',version:1,barber:chairs[1]});
     }
     const before=await estimates(db,await salon(db,sid,'id'),await state(db,sid));
     const started=+(await loadTicket(db,qr.id)).started_at!;
     await action(owner,qr.id,{action:'add',version:2,services:[services[2]]});
     assert.equal(+(await loadTicket(db,qr.id)).started_at!,started);
     assert.notDeepEqual((await estimates(db,await salon(db,sid,'id'),await state(db,sid))).get(remote.id),before.get(remote.id));
     await db.query("update tickets set started_at=clock_timestamp()-interval '35 minutes' where id=$1",[qr.id]);
     const key=randomUUID(),complete={action:'complete',version:3};
     const result=await action(owner,qr.id,complete,key);
     assert.deepEqual(await action(owner,qr.id,complete,key),result);
     const {rows:[sample]}=await db.query('select bundle,minutes,excluded from visit_samples where ticket_id=$1',[qr.id]);
     assert.deepEqual(sample.bundle,[services[0],services[2]]);assert.ok(sample.minutes>=35&&!sample.excluded);
     const {rows:events}=await db.query('select action,detail from ticket_events where ticket_id=$1 order by id',[qr.id]);
     assert.deepEqual(events.map(e=>e.action),['join','start','add','complete']);
     assert.equal(events[0].detail.services.length,1);
     await assert.rejects(action(guest,qr.id,{action:'exclude',version:4,reason:'test'}),fault('access_denied'));
     await action(owner,qr.id,{action:'exclude',version:4,reason:'Clock was wrong'});
     assert.equal((await db.query('select excluded from visit_samples where ticket_id=$1',[qr.id])).rows[0].excluded,true);
   });
   await t.test('expired calls hold chairs, tail requeue and no-show preserve token history',async()=>{
     await action(owner,remote.id,{action:'call',version:2,barber:chairs[0]});
     await assert.rejects(action(owner,remote.id,{action:'no-show',version:3,reason:'absent'}),fault('call_unavailable'));
     await db.query("update tickets set deadline=clock_timestamp()-interval '1 second' where id=$1",[remote.id]);
     const next=await admit(owner,'walk-in',[services[0]]);
     assert.equal((await estimates(db,await salon(db,sid,'id'),await state(db,sid))).get(next.id),undefined);
     await action(owner,remote.id,{action:'requeue',version:3,reason:'Guest asked to wait'});
     assert.deepEqual((await state(db,sid)).queue.filter(t=>t.stage==='waiting').map(t=>t.code),[next.code,remote.code]);
     await action(owner,next.id,{action:'call',version:1,barber:chairs[0]});
     await db.query("update tickets set deadline=clock_timestamp()-interval '1 second' where id=$1",[next.id]);
     await action(owner,next.id,{action:'no-show',version:2,reason:'Guest absent'});
     assert.equal((await loadTicket(db,next.id)).stage,'no_show');
     const report=await metrics(db,await salon(db,sid,'id'),'2000-01-01','2099-01-01');
     assert.equal(report.no_show,1);assert.equal(report.completed,1);assert.equal(report.usable_timings,0);
   });
   await t.test('quotes retain paise, free and unlisted amounts across edits and menu changes',async()=>{
     const ticket=await admit(owner,'walk-in',[services[0],services[1]]);
     const prices=async()=>(await loadTicket(db,ticket.id)).services.map(line=>line.price_paise);
     const menuPrice=(id:string,price:number|null)=>write(async(tx,s)=>{
       const service=(await state(tx,s.id)).services.find(line=>line.id===id)!;
       return configure(tx,s,{kind:'service',...service,price_paise:price});
     });
     await menuPrice(services[0],31050);
     assert.deepEqual(await prices(),[25000,10000]);
     await action(owner,ticket.id,{action:'edit',version:1,services:[...services]});
     assert.deepEqual(await prices(),[25000,10000,null]);
     await menuPrice(services[2],0);
     await action(owner,ticket.id,{action:'edit',version:2,services:[services[1],services[2]]});
     assert.deepEqual(await prices(),[10000,null]);
     await action(owner,ticket.id,{action:'edit',version:3,services:[services[0],services[1]]});
     await action(owner,ticket.id,{action:'edit',version:4,services:[...services]});
     assert.deepEqual(await prices(),[31050,10000,0]);
   });
   await t.test('failed mutations roll back sequence, writes and revision',async()=>{
     const original=await salon(db,sid,'id');
     await assert.rejects(write((tx,s)=>mutate(tx,s,owner,'rollback-test',randomUUID(),{},async()=>{
       await tx.query('update salons set next_sequence=next_sequence+1 where id=$1',[sid]);
       throw new Error('forced rollback');
     })),/forced rollback/);
     const after=await salon(db,sid,'id');
     assert.equal(after.next_sequence,original.next_sequence);assert.equal(after.revision,original.revision);
     assert.equal((await db.query('select count(*)::text n from revision_outbox where salon_id=$1',[sid])).rows[0].n,after.revision.toString());
   });
 }finally{await memory?.close();await pool?.end()}
});
test('ETA configured, learned, skill-dependent, overdue and parallel-chair scenarios',()=>{
 const now=new Date();
 const service:Service={id:services[0],name:'Haircut',name_hi:'हेयरकट',active:true,minutes:20};
 const chair:Chair={id:chairs[0],name:'Asha',availability:'available',pending:null,skills:[service.id]};
 const queue:Ticket[]=Array.from({length:4},(_,i)=>({id:String(i),code:'Q'+i,version:1,stage:'waiting',channel:'qr',
   sequence:String(i),barber_id:null,joined_at:now,started_at:null,deadline:null,services:[service]}));
 assert.deepEqual(forecast(queue,[chair],[],now).get('1'),[15,30]);
 const data:Sample[]=Array.from({length:15},()=>({barber_id:chair.id,bundle:[service.id],minutes:60}));
 assert.deepEqual(forecast(queue,[chair],data.slice(0,9),now).get('1'),[15,30]);
 assert.ok(forecast(queue,[chair],data,now).get('1')![0]>15);
 assert.deepEqual(forecast(queue,[chair,{...chair,id:chairs[1]}],[],now).get('1'),[0,5]);
 assert.equal(forecast(queue,[{...chair,skills:[]}],[],now).get('1'),undefined);
 queue[0]={...queue[0],stage:'in_service',barber_id:chair.id,started_at:new Date(+now-120*60000)};
 assert.deepEqual(forecast(queue,[chair],[],now).get('1'),[5,15]);
 assert.equal(forecast(queue,[{...chair,pending:'off'}],[],now).get('1'),undefined);
});
