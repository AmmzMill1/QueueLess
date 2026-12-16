import {test,expect,request,type APIRequestContext} from '@playwright/test';
import {createClient} from '@supabase/supabase-js';
import pg from 'pg';
import {randomUUID} from 'node:crypto';
import {hash,secret} from '../../lib/queue';
import {chairs,services,sid} from '../fixture';
import type {Live} from '../../ui/shared';
const origin=process.env.QUEUELESS_E2E_ORIGIN??'http://localhost:3310';
const write=(client:APIRequestContext,path:string,data:unknown,method='POST')=>
 client.fetch(path,{method,data,headers:{Origin:origin,'Idempotency-Key':randomUUID()}});
test('pilot load latency with 100 tickets, 10 chairs and 30 viewers',async()=>{
 test.skip(process.env.QUEUELESS_LOAD!=='1','Opt in using a fresh disposable local demo database');
 test.setTimeout(160000);
 const database=process.env.QUEUELESS_BROWSER_DATABASE;
 if(!database||!['localhost','127.0.0.1'].includes(new URL(database).hostname))throw Error('Set a disposable loopback QUEUELESS_BROWSER_DATABASE.');
 const db=new pg.Client({connectionString:database});
 const owner=await request.newContext({baseURL:origin,timeout:12000});
 const clients:APIRequestContext[]=[];
 const cleanup:(()=>void)[]=[];
 const tickets:{id:string;token:string}[]=[];
 try {
   await db.connect();
   await db.query('begin');
   const {rows:[fresh]}=await db.query("select slug,next_sequence from salons where id=$1 for update",[sid]);
   expect(fresh?.slug).toBe('demo');expect(fresh?.next_sequence).toBe('1');
   expect((await db.query('select count(*)::int n from barbers where salon_id=$1',[sid])).rows[0].n).toBe(2);
   for(let i=0;i<8;i++){
     const id=randomUUID();
     await db.query("insert into barbers(salon_id,id,name,availability) values($1,$2,$3,'available')",[sid,id,'Test chair '+i]);
     await db.query('insert into barber_skills values($1,$2,$3)',[sid,id,services[0]]);
   }
   for(let i=1;i<=100;i++){
     const id=randomUUID(),token=secret();
     await db.query("insert into tickets(salon_id,id,code,channel,sequence,tracking_hash) values($1,$2,$3,'qr',$4,$5)",
       [sid,id,'Q'+String(i).padStart(3,'0'),i,hash(token)]);
     await db.query("insert into ticket_services select salon_id,$2,id,name,name_hi,minutes from services where salon_id=$1 and id=$3",[sid,id,services[0]]);
     tickets.push({id,token});
   }
   await db.query('update salons set next_sequence=101 where id=$1',[sid]);
   await db.query('commit');
   const login=await write(owner,'/api/auth/login',{email:'owner@queueless.test',password:process.env.DEMO_PASSWORD??'local-fixture-password'});
   expect(login.ok()).toBeTruthy();
   const settings='/api/owner/salons/'+sid+'/settings';
   const boardKey=(await (await write(owner,settings,{kind:'board'},'PATCH')).json()).key;
   const board='/api/board/'+sid,queue='/api/staff/salons/'+sid+'/queue';
   const viewers=await Promise.all(Array.from({length:30},async(_,i)=>{
     const client=await request.newContext({baseURL:origin,timeout:12000,storageState:i>=20?await owner.storageState():undefined});
     clients.push(client);
     let path=board;
     if(i<10) expect((await write(client,board,{key:boardKey})).ok()).toBeTruthy();
     else if(i<20){
       const {id,token}=tickets[i-10];
       expect((await write(client,'/api/ticket-access',{id,secret:token})).ok()).toBeTruthy();
       path='/api/tickets/'+id;
     }else path=queue;
     const observations=new Map<string,number>();
     let live:Live|null=null,reading=false;
     async function refresh(){
       if(reading)return;
       reading=true;
       try{
         const response=await client.get(path);
         if(!response.ok())return;
         const snapshot=await response.json();
         live=snapshot.live;
         if(!observations.has(snapshot.revision))observations.set(snapshot.revision,performance.now());
       }finally{reading=false}
     }
     await refresh();
     const run=()=>void refresh().catch(()=>{});
     const timeout=setTimeout(()=>{
       run();
       const interval=setInterval(run,15000);
       cleanup.push(()=>clearInterval(interval));
     },500*i);
     cleanup.push(()=>clearTimeout(timeout));
     const access=live as Live|null;
     if(access){
       const supabase=createClient(access.url,access.key,{accessToken:async()=>live?.token??null});
       const channel=supabase.channel(access.topic,{config:{private:true}});
       await new Promise<void>((resolve,reject)=>{
         const handle=setTimeout(()=>reject(Error('Realtime subscription timed out')),10000);
         channel.on('broadcast',{event:'revision'},run).subscribe(status=>{
           if(status==='SUBSCRIBED'){clearTimeout(handle);resolve();run()}
         });
       });
       cleanup.push(()=>{void supabase.removeChannel(channel)});
     }
     return {observations,realtime:!!access};
   }));
   const timings:number[]=[];
   const ticket=tickets[0];
   for(let i=0;i<4;i++){
     const calling=i%2===0;
     const command=await write(owner,'/api/staff/tickets/'+ticket.id+'/actions',calling?
       {version:i+1,action:'call',barber:chairs[0]}:{version:i+1,action:'release',reason:'Synthetic load check'});
     const committed=performance.now();
     expect(command.ok()).toBeTruthy();
     const {revision}=await (await owner.get(queue)).json();
     await expect.poll(()=>viewers.every(viewer=>viewer.observations.has(revision)),{timeout:24000,intervals:[100,250,500]}).toBeTruthy();
     for(const viewer of viewers)timings.push(Math.max(0,viewer.observations.get(revision)!-committed));
   }
   timings.sort((a,b)=>a-b);
   const within=timings.filter(value=>value<=5000).length;
   const realtime=viewers.every(viewer=>viewer.realtime),p95=Math.round(timings[Math.ceil(timings.length*.95)-1]);
   console.log(JSON.stringify({mode:realtime?'private broadcast + polling':'polling fallback',
     population:{tickets:100,barbers:10,viewers:30},observations:timings.length,withinFiveSeconds:within,p95Milliseconds:p95}));
   if(realtime)expect(within/timings.length).toBeGreaterThanOrEqual(.95);
 }finally{
   for(const stop of cleanup)stop();
   await Promise.allSettled([owner.dispose(),...clients.map(client=>client.dispose()),db.end()]);
 }
});
