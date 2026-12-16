import {cookies} from 'next/headers';
import {NextResponse} from 'next/server';
import {createHmac,timingSafeEqual} from 'node:crypto';
import {z} from 'zod';
import {auth,cookieAttrs,hintAccess,userId} from '../../../lib/auth';
import {transaction} from '../../../lib/db';
import {Fault,assert,admission,estimates,hash,join,loadTicket,locateTicket,membership,mutate,salon,secret,state,ticketAction,type Actor} from '../../../lib/queue';
import {eligible} from '../../../lib/eta';
import {configure,ids,metrics,settingsInput,statuses,uuid} from '../../../lib/settings';

const joinInput=z.object({channel:z.enum(['qr','remote']),services:ids});
const actionInput=z.object({action:z.enum(['edit','call','start','cancel','release','requeue','no-show','add','complete','void','exclude']),
 version:z.number().int().positive(),barber:uuid.optional(),services:ids.optional(),reason:z.string().trim().min(1).max(500).optional()});
const headers={'Cache-Control':'private, no-store','Referrer-Policy':'no-referrer'};
const json=(value:unknown,status=200)=>NextResponse.json(value,{status,headers});
const ticketCookie=(id:string)=>'ql_t_'+id;
const boardCookie=(id:string)=>'ql_b_'+id;
function capability(kind:string,id:string,digest:string) {
 const signing=process.env.APP_SECRET;
 if(!signing) throw Error('APP_SECRET is required');
 return createHmac('sha256',signing).update(kind+':'+id+':'+digest).digest('hex');
}
function equal(a:string|undefined,b:string) {
 return !!a && a.length===b.length && timingSafeEqual(Buffer.from(a),Buffer.from(b));
}
function view(s:Awaited<ReturnType<typeof salon>>) {
 return {id:s.id,slug:s.slug,name:s.name,name_hi:s.name_hi,timezone:s.timezone,revision:s.revision,generated:s.generated};
}
type Context={params:Promise<{route:string[]}>};
async function route(req:Request,context:Context) {
 const parts=(await context.params).route;
 const [scope,a,b,c]=parts;
 const path=parts.join('/');
 const method=req.method;
 const read=method==='GET';
 const jar=await cookies();
 try {
   if(!read) {
     const origin=process.env.APP_ORIGIN??'http://localhost:3000';
     assert(req.headers.get('origin')===origin,403,'wrong_origin');
     assert(req.headers.get('content-type')?.startsWith('application/json'),415,'invalid_input');
     assert(Number(req.headers.get('content-length')??0)<=16384,413,'invalid_input');
   }
   const input=async <T>(schema:z.ZodType<T>)=>{
     const raw=await req.text();
     assert(raw.length<=16384,413,'invalid_input');
     try{return schema.parse(JSON.parse(raw))}catch {throw new Fault(422,'invalid_input')}
   };
   const key=()=>{
     const parsed=uuid.safeParse(req.headers.get('idempotency-key'));
     assert(parsed.success,422,'idempotency_required');
     return parsed.data;
   };
   if(path==='auth/login' && method==='POST'){
     const body=await input(z.object({email:z.email(),password:z.string().min(1).max(256)}));
     const {data,error}=await auth().auth.signInWithPassword(body);
     assert(!error&&data.session,401,'sign_in_failed');
     const identity=data.session.user.id;
     const allowed=await transaction(async db=>(await db.query("select 1 from memberships where user_id=$1 and active and role='owner' limit 1",[identity])).rowCount);
     assert(allowed,403,'access_denied');
     jar.set('ql_access',data.session.access_token,{...cookieAttrs,maxAge:data.session.expires_in});
     jar.set('ql_refresh',data.session.refresh_token,{...cookieAttrs,maxAge:7*86400});
     return json({ok:true});
   }
   if(path==='auth/refresh' && method==='POST') {
     const token=jar.get('ql_refresh')?.value;
     assert(token,401,'sign_in_required');
     const {data}=await auth().auth.refreshSession({refresh_token:token});
     assert(data.session,401,'sign_in_required');
     const identity=data.session.user.id;
     const allowed=await transaction(async db=>(await db.query("select 1 from memberships where user_id=$1 and active and role='owner' limit 1",[identity])).rowCount);
     assert(allowed,403,'access_denied');
     jar.set('ql_access',data.session.access_token,{...cookieAttrs,maxAge:data.session.expires_in});
     jar.set('ql_refresh',data.session.refresh_token,{...cookieAttrs,maxAge:7*86400});
     return json({ok:true});
   }
   if(path==='auth/logout' && method==='POST') {
     jar.delete('ql_access');jar.delete('ql_refresh');
     return json({ok:true});
   }
   if(path==='auth/locations' && read){
     const user=await userId();
     assert(user,401,'sign_in_required');
     return json(await transaction(async db=>(await db.query(`select s.id,s.slug,s.name,s.name_hi,m.role
       from memberships m join salons s on m.salon_id=s.id where m.user_id=$1 and m.active and m.role='owner' order by s.name`,[user])).rows));
   }
   if(scope==='salons' && parts.length===3 && b==='join' && read){
     if(!jar.has('ql_browser')) jar.set('ql_browser',secret(),{...cookieAttrs,maxAge:30*86400});
     return json(await transaction(async db=>{
       const s=await salon(db,a,'slug');
       const floor=await state(db,s.id);
       const channel=new URL(req.url).searchParams.get('entry')==='remote'?'remote':'qr';
       return {...view(s),blocked:admission(s,floor,channel),categories:floor.categories.filter(c=>c.active),configured:floor.shortcuts.length>0,shortcuts:floor.shortcuts.filter(k=>k.active&&(floor.services.some(v=>v.active&&v.id===k.service_id)||floor.categories.some(c=>c.active&&c.id===k.category_id))),services:floor.services.filter(service=>service.active)};
     }));
   }
   if(scope==='salons' && parts.length===3 && b==='tickets' && method==='POST'){
     const browser=jar.get('ql_browser')?.value;
     assert(browser,409,'refresh_to_join');
     const body=await input(joinInput);
     const actor:Actor={role:'guest',id:hash(browser)};
     const idempotency=key();
     const ip=process.env.TRUST_PROXY==='1'?req.headers.get('x-forwarded-for')?.split(',').at(-1)?.trim():undefined;
     return json(await transaction(async db=>{
       const s=await salon(db,a,'slug',true);
       return mutate(db,s,actor,'join',idempotency,body,()=>join(db,s,actor,body.channel,body.services,ip));
     },true));
   }
   if(path==='ticket-access' && method==='POST'){
     const body=await input(z.object({id:uuid,secret:z.string().max(100)}));
     await transaction(async db=>{
       const record=await locateTicket(db,body.id);
       assert(record.tracking_hash && equal(hash(body.secret),record.tracking_hash),403,'access_denied');
       jar.set(ticketCookie(body.id),capability('ticket',body.id,record.tracking_hash),{...cookieAttrs,maxAge:30*86400});
     });
     return json({ok:true});
   }
   if(scope==='tickets' && parts.length<=3){
     const proof=jar.get(ticketCookie(a))?.value;
     assert(proof,403,'access_denied');
     return json(await transaction(async db=>{
       const record=await locateTicket(db,a);
       assert(record.tracking_hash && equal(proof,capability('ticket',a,record.tracking_hash)),403,'access_denied');
       const s=await salon(db,record.salon_id,'id',!read);
       const t=await loadTicket(db,a);
       if(read && parts.length===2) {
         const floor=await state(db,s.id);
         const ahead=floor.queue.filter(other=>BigInt(other.sequence)<BigInt(t.sequence)&&['waiting','called'].includes(other.stage)).length;
         const chairs=floor.chairs.filter(c=>eligible(c,t.services));
         const allBusy=t.stage==='waiting'&&ahead===0&&chairs.length>0&&chairs.every(c=>c.availability==='available'&&!c.pending&&floor.queue.some(job=>job.barber_id===c.id&&job.stage==='in_service'));
         return {...view(s),busyChairsAhead:allBusy?chairs.length:0,ticket:{id:t.id,code:t.code,version:t.version,stage:t.stage,deadline:t.deadline,services:t.services},
           ahead,eta:t.stage==='waiting'?(await estimates(db,s,floor)).get(a)??null:null,
           services:floor.services.filter(service=>service.active),live:hintAccess(s.id)};
       }
       assert((b==='services'&&method==='PATCH')||(b==='cancel'&&method==='POST'),404,'route_not_found');
       const body=await input(z.object({version:z.number().int().positive(),services:ids.optional()}));
       const actor:Actor={role:'guest',id:a};
       return mutate(db,s,actor,b,key(),body,()=>ticketAction(db,s,actor,t,{...body,action:b==='services'?'edit':'cancel'}));
     },!read));
   }
   if(scope==='board' && parts.length===2){
     if(method==='POST'){
       const body=await input(z.object({key:z.string().max(100)}));
       await transaction(async db=>{
         const s=await salon(db,hash(body.key),'board_hash');
         assert(s.id===a,403,'access_denied');
         jar.set(boardCookie(a),capability('board',a,hash(body.key)),{...cookieAttrs,maxAge:86400});
       });
       return json({ok:true});
     }
     assert(read,404,'route_not_found');
     return json(await transaction(async db=>{
       const s=await salon(db,a,'id');
       const {rows:[board]}=await db.query('select board_hash from salons where id=$1',[s.id]);
       assert(board.board_hash && equal(jar.get(boardCookie(a))?.value,capability('board',a,board.board_hash)),403,'access_denied');
       const {rows}=await db.query<{code:string;stage:string}>("select code,stage from tickets where salon_id=$1 and stage in ('called','in_service') order by sequence",[s.id]);
       return {name:s.name,name_hi:s.name_hi,timezone:s.timezone,generated:s.generated,revision:s.revision,
         called:rows.filter(t=>t.stage==='called').map(t=>t.code),active:rows.filter(t=>t.stage==='in_service').map(t=>t.code),live:hintAccess(s.id)};
     }));
   }
   if(scope==='staff'||scope==='owner') {
     const user=await userId();
     assert(user,401,'sign_in_required');
     return json(await transaction(async db=>{
       const isTicket=a==='tickets'&&c==='actions'&&parts.length===4;
       const isChair=a==='barbers'&&c==='availability'&&parts.length===4;
       const params=new URL(req.url).searchParams;
       const sid=isTicket?(await locateTicket(db,b)).salon_id:isChair?params.get('salon'):b;
       assert(sid && uuid.safeParse(sid).success,404,'salon_not_found');
       await membership(db,sid,user);
       const s=await salon(db,sid,'id',!read);
       const actor=await membership(db,sid,user);
       assert(actor.role==='owner',403,'access_denied');
       const floor=await state(db,s.id);
       if(scope==='staff'&&a==='salons'&&parts.length===4&&c==='queue'&&read){
         const predictions=await estimates(db,s,floor);
         return {...view(s),...floor,actor,paused:s.paused,blocked:admission(s,floor,'qr'),estimates:Object.fromEntries(predictions),live:hintAccess(s.id)};
       }
       if(scope==='staff'&&a==='salons'&&parts.length===4&&c==='walk-ins'&&method==='POST'){
         const body=await input(z.object({services:ids}));
         return mutate(db,s,actor,'walk-in',key(),body,()=>join(db,s,actor,'walk-in',body.services));
       }
       if(scope==='staff'&&isTicket&&method==='POST'){
         const body=await input(actionInput);
         return mutate(db,s,actor,'ticket:'+b,key(),body,async()=>ticketAction(db,s,actor,await loadTicket(db,b),body));
       }
       if(scope==='staff'&&isChair&&method==='PATCH'){
         assert(floor.chairs.some(chair=>chair.id===b),404,'chair_unavailable');
         const body=await input(z.object({availability:statuses}));
         return mutate(db,s,actor,'availability:'+b,key(),body,async()=>{
           const assignment=floor.queue.find(t=>t.barber_id===b&&['called','in_service'].includes(t.stage));
           assert(assignment?.stage!=='called',409,'resolve_call_first');
           const active=assignment?.stage==='in_service';
           await db.query(active?'update barbers set pending=$3 where salon_id=$1 and id=$2':'update barbers set availability=$3,pending=null where salon_id=$1 and id=$2',
             [s.id,b,body.availability]);
           return {ok:true,scheduled:active};
         });
       }
       if(scope==='owner'&&a==='salons'&&parts.length===4){
         if(c==='settings'&&read) {
           const hours=(await db.query('select weekday,opens,closes from salon_hours where salon_id=$1 order by weekday,opens',[s.id])).rows;
           const overrides=(await db.query('select local_date::text,opens,closes from salon_date_hours where salon_id=$1 order by local_date,opens',[s.id])).rows;
           const {paused,remote,capacity,remote_limit,grace_minutes}=s;
           return {...view(s),paused,remote,capacity,remote_limit,grace_minutes,hours,overrides,categories:floor.categories,shortcuts:floor.shortcuts,chairs:floor.chairs,services:floor.services};
         }
         if(c==='settings'&&method==='PATCH'){
           const body=await input(settingsInput);
           return mutate(db,s,actor,'settings',key(),body,()=>configure(db,s,body));
         }
         if(c==='metrics'&&read){

           const today=new Intl.DateTimeFormat('sv-SE',{timeZone:s.timezone,year:'numeric',month:'2-digit',day:'2-digit'}).format(s.generated);
           const from=params.get('from')??'2000-01-01',to=params.get('to')??today;
           assert(z.iso.date().safeParse(from).success&&z.iso.date().safeParse(to).success&&from<=to,422,'invalid_input');
           const {rows:recent}=await db.query("select t.id,t.version,t.code,v.excluded from visit_samples v join tickets t on t.salon_id=v.salon_id and t.id=v.ticket_id where t.salon_id=$1 and (t.joined_at at time zone $4)::date between $2::date and $3::date order by v.completed_at desc limit 25",[s.id,from,to,s.timezone]);
           return {...view(s),...await metrics(db,s,from,to),from,to,recent};
         }
       }
       throw new Fault(404,'route_not_found');
     },!read));
   }
   throw new Fault(404,'route_not_found');
 } catch(error) {
   if(error instanceof Fault) return json({error:error.code},error.status);
   console.error('QueueLess request failed',error instanceof Error?error.name:'unknown');
   return json({error:'server_error'},500);
 }
}
export {route as GET,route as POST,route as PATCH};
