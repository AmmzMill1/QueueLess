import {randomBytes,createHash,createCipheriv,createDecipheriv} from 'node:crypto';
import type {DB} from './db';
import type {Category,Shortcut} from './catalog';
import {eligible,forecast,type Chair,type Sample,type Service,type Ticket} from './eta';

export class Fault extends Error {
 constructor(public status:number,public code:string){super(code)}
}
export function assert(condition:unknown,status:number,code:string):asserts condition {
 if(!condition) throw new Fault(status,code);
}
export const hash=(value:string)=>createHash('sha256').update(value).digest('hex');
export const secret=()=>randomBytes(24).toString('base64url');
function encryptionKey() {
 const value=process.env.APP_SECRET;
 if(!value || !/^[0-9a-f]{64}$/i.test(value)) throw Error('Set APP_SECRET to 32 random bytes in hex');
 return Buffer.from(value,'hex');
}
function seal(value:unknown) {
 const iv=randomBytes(12);
 const cipher=createCipheriv('aes-256-gcm',encryptionKey(),iv);
 const encrypted=Buffer.concat([cipher.update(JSON.stringify(value)),cipher.final()]);
 return Buffer.concat([iv,cipher.getAuthTag(),encrypted]).toString('base64url');
}
function open(value:string) {
 const bytes=Buffer.from(value,'base64url');
 const cipher=createDecipheriv('aes-256-gcm',encryptionKey(),bytes.subarray(0,12));
 cipher.setAuthTag(bytes.subarray(12,28));
 return JSON.parse(Buffer.concat([cipher.update(bytes.subarray(28)),cipher.final()]).toString());
}
export type Actor={id:string;role:'owner'|'operator'|'barber'|'guest';barber_id?:string|null};
export type Salon={
 id:string;slug:string;name:string;name_hi:string;timezone:string;paused:boolean;remote:boolean;
 capacity:number;remote_limit:number;grace_minutes:number;revision:string;next_sequence:string;
 generated:Date;is_open:boolean;
};
export async function salon(db:DB,key:string,by:'id'|'slug'|'board_hash',lock=false):Promise<Salon> {
 if(lock) {
   const locked=await db.query('select id from salons where '+by+'::text=$1 for update',[key]);
   assert(locked.rowCount,404,'salon_not_found');
 }
 const {rows:[row]}=await db.query(`select s.*, clock_timestamp() as generated,
  case when exists(select from salon_date_hours h where h.salon_id=s.id and h.local_date=t.local_now::date)
   then exists(select from salon_date_hours h where h.salon_id=s.id and h.local_date=t.local_now::date
     and t.local_now::time>=h.opens and t.local_now::time<h.closes)
   else exists(select from salon_hours h where h.salon_id=s.id and h.weekday=extract(dow from t.local_now)
     and t.local_now::time>=h.opens and t.local_now::time<h.closes) end as is_open
  from salons s cross join lateral (select clock_timestamp() at time zone s.timezone as local_now) t where s.`+by+'::text=$1',[key]);
 assert(row,404,'salon_not_found');
 return row;
}
export async function membership(db:DB,id:string,user:string|null):Promise<Actor> {
 assert(user,401,'sign_in_required');
 const {rows:[member]}=await db.query("select role,barber_id from memberships where salon_id=$1 and user_id=$2 and active and role='owner'",[id,user]);
 assert(member,403,'access_denied');
 return {...member,id:user};
}
const ticketSelect=`select t.id,t.code,t.version,t.stage,t.channel,t.sequence,t.barber_id,t.joined_at,t.started_at,t.deadline,
 coalesce((select jsonb_agg(jsonb_build_object('id',service_id,'name',name,'name_hi',name_hi,'minutes',minutes,'price_paise',price_paise,'active',true)
 order by service_id) from ticket_services where salon_id=t.salon_id and ticket_id=t.id),'[]') as services from tickets t`;
export async function locateTicket(db:DB,id:string) {
 const {rows:[row]}=await db.query<{salon_id:string;tracking_hash:string|null}>('select salon_id,tracking_hash from tickets where id::text=$1',[id]);
 assert(row,404,'ticket_not_found');
 return row;
}
export async function loadTicket(db:DB,id:string) {
 const {rows:[row]}=await db.query<Ticket>(ticketSelect+' where t.id::text=$1',[id]);
 assert(row,404,'ticket_not_found');
 return row;
}
export async function state(db:DB,id:string) {
 const queue=(await db.query<Ticket>(ticketSelect+" where t.salon_id=$1 and t.stage in ('waiting','called','in_service') order by t.sequence",[id])).rows;
 const chairs=(await db.query<Chair>(`select b.id,b.name,b.availability,b.pending,array(select service_id from barber_skills
   where salon_id=b.salon_id and barber_id=b.id order by service_id) as skills from barbers b where salon_id=$1 order by id`,[id])).rows;
 const services=(await db.query<Service>(`select v.id,v.name,v.name_hi,v.minutes,v.active as listed,v.active and coalesce(c.active,true) as active,v.price_paise,v.category_id,v.display_order from services v left join categories c on c.salon_id=v.salon_id and c.id=v.category_id where v.salon_id=$1 order by c.display_order,c.id,v.display_order nulls last,v.name,v.id`,[id])).rows;
 const categories=(await db.query<Category>('select * from categories where salon_id=$1 order by display_order,name,id',[id])).rows;
 const shortcuts=(await db.query<Shortcut>('select * from shortcuts where salon_id=$1 order by display_order,name,id',[id])).rows;
 return {queue,chairs,services,categories,shortcuts};
}
async function history(db:DB,s:Salon) {
 return (await db.query<Sample>(`with recent as (
   select barber_id,bundle,minutes,completed_at,ticket_id,
   row_number() over(partition by bundle order by completed_at desc,ticket_id) as salon_rank,
   row_number() over(partition by barber_id,bundle order by completed_at desc,ticket_id) as chair_rank
   from visit_samples where salon_id=$1 and not excluded and minutes between 1 and 480
     and completed_at between $2::timestamptz-interval '90 days' and $2)
   select barber_id,bundle,minutes from recent where salon_rank<=100 or chair_rank<=100
   order by completed_at desc,ticket_id`,[s.id,s.generated])).rows;
}
export async function estimates(db:DB,s:Salon,floor:Awaited<ReturnType<typeof state>>) {
 return forecast(floor.queue,floor.chairs,await history(db,s),s.generated);
}
export function admission(s:Salon,floor:Awaited<ReturnType<typeof state>>,channel:string) {
 if(channel!=='walk-in') {
   if(s.paused) return 'paused';
   if(!s.is_open) return 'closed';
   if(channel==='remote' && !s.remote) return 'remote_disabled';
   if(!floor.chairs.some(c=>c.availability==='available')) return 'unstaffed';
 }
 if(floor.queue.length>=s.capacity) return 'capacity';
 if(channel==='remote' && floor.queue.filter(t=>t.channel==='remote').length>=s.remote_limit) return 'remote_capacity';
 return null;
}
export async function mutate<T>(db:DB,s:Salon,actor:Actor,op:string,key:string,payload:unknown,run:()=>Promise<T>) {
 const requestHash=hash(JSON.stringify(payload));
 const args=[s.id,actor.id,op,key];
 const {rows:[replay]}=await db.query('select request_hash,response from request_keys where salon_id=$1 and actor=$2 and operation=$3 and key=$4 and expires>now()',args);
 if(replay) {
   assert(requestHash===replay.request_hash,409,'key_reused');
   return open(replay.response) as T;
 }
 await db.query('delete from request_keys where salon_id=$1 and expires<=now()',[s.id]);
 const result=await run();
 const {rows:[revision]}=await db.query('update salons set revision=revision+1 where id=$1 returning revision',[s.id]);
 await db.query('insert into revision_outbox(salon_id,revision) values($1,$2)',[s.id,revision.revision]);
 await db.query('insert into request_keys(salon_id,actor,operation,key,request_hash,response) values($1,$2,$3,$4,$5,$6)',[...args,requestHash,seal(result)]);
 return result;
}
function selection(ids:string[],services:Service[]) {
 const map=new Map(services.filter(s=>s.active).map(s=>[s.id,s]));
 return ids.map(id=>{
   const entry=map.get(id);
   assert(entry,422,'service_unavailable');
   return entry;
 });
}
async function addServices(db:DB,sid:string,tid:string,services:Service[]) {
 for(const service of services) await db.query(
  'insert into ticket_services(salon_id,ticket_id,service_id,name,name_hi,minutes,price_paise) values($1,$2,$3,$4,$5,$6,$7)',
  [sid,tid,service.id,service.name,service.name_hi,service.minutes,service.price_paise??null]);
}
async function event(db:DB,sid:string,tid:string,actor:Actor,action:string,previous:string|null,next:string,detail:unknown) {
 await db.query('insert into ticket_events(salon_id,ticket_id,actor,action,previous,next,detail) values($1,$2,$3,$4,$5,$6,$7)',
  [sid,tid,actor.role+':'+actor.id,action,previous,next,JSON.stringify(detail)]);
}
async function sequence(db:DB,id:string) {
 return (await db.query('update salons set next_sequence=next_sequence+1 where id=$1 returning (next_sequence-1)::text as sequence',[id])).rows[0].sequence as string;
}
export async function join(db:DB,s:Salon,actor:Actor,channel:string,ids:string[],ip?:string) {
 const floor=await state(db,s.id);
 const unavailable=admission(s,floor,channel);
 assert(!unavailable,409,unavailable ?? '');
 const services=selection(ids,floor.services);
 assert(floor.chairs.some(c=>eligible(c,services)),422,'ineligible_bundle');
 if(channel!=='walk-in') {
   await db.query("delete from admission_attempts where salon_id=$1 and at<now()-interval '1 minute'",[s.id]);
   for(const [scope,limit] of [['salon',Number(process.env.JOIN_SALON_PER_MINUTE ?? 100)],['browser:'+actor.id,Number(process.env.JOIN_BROWSER_PER_MINUTE ?? 5)],...(ip?[['ip:'+hash(ip),Number(process.env.JOIN_IP_PER_MINUTE ?? 30)]]:[])] as [string,number][]) {
     const {rows:[count]}=await db.query('select count(*)::int as n from admission_attempts where salon_id=$1 and scope=$2',[s.id,scope]);
     assert(count.n<limit,429,'rate_limit');
     await db.query('insert into admission_attempts(salon_id,scope) values($1,$2)',[s.id,scope]);
   }
 }
 const order=await sequence(db,s.id);
 const code='Q'+order.padStart(3,'0');
 const tracking=channel==='walk-in'?null:secret();
 const {rows:[{id}]}=await db.query('insert into tickets(salon_id,code,channel,sequence,tracking_hash,joined_at) values($1,$2,$3,$4,$5,$6) returning id',
   [s.id,code,channel,order,tracking?hash(tracking):null,s.generated]);
 await addServices(db,s.id,id,services);
 await event(db,s.id,id,actor,'join',null,'waiting',{services,channel});
 floor.queue.push(await loadTicket(db,id));
 const prediction=(await estimates(db,s,floor)).get(id);
 const baseline=forecast(floor.queue,floor.chairs,[],s.generated).get(id);
 await db.query('insert into join_forecasts(salon_id,ticket_id,predicted,baseline) values($1,$2,$3,$4)',[s.id,id,prediction??null,baseline??null]);
 return {id,code,tracking};
}
export type Action={action:string;version:number;barber?:string;services?:string[];reason?:string};
export async function ticketAction(db:DB,s:Salon,actor:Actor,ticket:Ticket,input:Action) {
 const {action,version,reason}=input;
 assert(ticket.version===version,409,'stale_version');
 const floor=await state(db,s.id);
 const assigned=ticket.barber_id;
 assert(actor.role==='owner'||actor.role==='guest',403,'access_denied');
 const privileged=actor.role==='owner';
 const staff=actor.role!=='guest';
 const chairId=input.barber??assigned;
 const chair=floor.chairs.find(c=>c.id===chairId);
 const waiting=ticket.stage==='waiting',called=ticket.stage==='called',active=ticket.stage==='in_service';
 const live=called && Number(ticket.deadline)>Number(s.generated);
 let next=ticket.stage, barber=assigned, order=ticket.sequence;
 let calledAt:Date|null=null, deadline=ticket.deadline, started=ticket.started_at, completed:Date|null=null;
 let detail:Record<string,unknown>={reason};

 if(actor.role==='guest') assert(['edit','cancel'].includes(action),403,'access_denied');
 switch(action) {
   case 'edit': {
     assert(waiting || (called && privileged),409,'invalid_state');
     const services=(input.services??[]).map(id=>ticket.services.find(line=>line.id===id)??selection([id],floor.services)[0]);
     assert(services.length,422,'select_services');
     assert(floor.chairs.some(c=>(!called || c.id===assigned)&&eligible(c,services)),422,'ineligible_bundle');
     detail={before:ticket.services,after:services};
     await db.query('delete from ticket_services where salon_id=$1 and ticket_id=$2 and not (service_id=any($3::uuid[]))',[s.id,ticket.id,input.services]);
     await addServices(db,s.id,ticket.id,services.filter(line=>!ticket.services.some(current=>current.id===line.id)));
     break;
   }
   case 'call':
   case 'start': {
     assert(staff && chair,403,'access_denied');
     if(called && action==='start') assert(live && chair.id===assigned,409,'call_unavailable');
     else {
       assert(waiting && chair.availability==='available' && !floor.queue.some(t=>t.barber_id===chair.id && ['called','in_service'].includes(t.stage)),409,'chair_unavailable');
       assert(floor.queue.find(t=>t.stage==='waiting'&&eligible(chair,t.services))?.id===ticket.id,409,'not_next_eligible');
     }
     barber=chair.id;
     if(action==='call') {
       next='called';
       calledAt=s.generated;
       deadline=new Date(+s.generated+s.grace_minutes*60000);
     } else { next='in_service'; started=s.generated; deadline=null }
     break;
   }
   case 'cancel':
     assert(waiting || called,409,'invalid_state');
     next='cancelled'; barber=null; deadline=null;
     break;
   case 'release':
   case 'requeue':
   case 'no-show':
     assert(privileged,403,'access_denied');
     assert(called && (action==='release'?live:!live),409,'call_unavailable');
     assert(reason,422,'reason_required');
     next=action==='no-show'?'no_show':'waiting';
     barber=null; deadline=null;
     if(action==='requeue') order=await sequence(db,s.id);
     break;
   case 'add': {
     assert(active && privileged,403,'access_denied');
     const added=selection(input.services??[],floor.services);
     const assignedChair=floor.chairs.find(c=>c.id===assigned);
     assert(added.length && assignedChair && eligible(assignedChair,added) &&
       added.every(s=>!ticket.services.some(current=>s.id===current.id)),422,'ineligible_bundle');
     await addServices(db,s.id,ticket.id,added);
     detail={before:ticket.services,added};
     break;
   }
   case 'void':
   case 'complete': {
     assert(active,409,'invalid_state');
     assert(action==='void'?actor.role==='owner':staff,403,'access_denied');
     if(action==='void') assert(reason,422,'reason_required');
     next=action==='void'?'voided':'completed';
     completed=s.generated;
     if(action==='complete') {
       const minutes=(+s.generated-Number(started))/60000;
       await db.query('insert into visit_samples(salon_id,ticket_id,barber_id,bundle,minutes,completed_at,excluded) values($1,$2,$3,$4,$5,$6,$7)',
         [s.id,ticket.id,assigned,ticket.services.map(s=>s.id).sort(),Math.max(0,minutes),completed,minutes<1||minutes>480]);
     }
     await db.query('update barbers set availability=coalesce(pending,availability),pending=null where salon_id=$1 and id=$2',[s.id,assigned]);
     break;
   }
   case 'exclude':
     assert(actor.role==='owner',403,'access_denied');
     assert(ticket.stage==='completed',409,'invalid_state');
     assert(reason,422,'reason_required');
     await db.query('update visit_samples set excluded=true where salon_id=$1 and ticket_id=$2',[s.id,ticket.id]);
     break;
   default: throw new Fault(422,'unknown_action');
 }
 await db.query(`update tickets set stage=$3,barber_id=$4,sequence=$5,called_at=coalesce($6,called_at),
   deadline=$7,started_at=$8,completed_at=coalesce($9,completed_at),version=version+1 where salon_id=$1 and id=$2`,
   [s.id,ticket.id,next,barber,order,calledAt,deadline,started,completed]);
 await event(db,s.id,ticket.id,actor,action,ticket.stage,next,detail);
 return {id:ticket.id,stage:next,version:version+1};
}
