import {z} from 'zod';
import type {DB} from './db';
import {assert,hash,secret,state,type Salon} from './queue';
import {eligible} from './eta';
export const uuid=z.uuid();
export const ids=z.array(uuid).min(1).max(25).refine(xs=>new Set(xs).size===xs.length);
export const statuses=z.enum(['available','break','off']);
const hour=z.string().regex(/^(?:[01][0-9]|2[0-3]):[0-5][0-9]$|^24:00$/);
const window=z.object({opens:hour,closes:hour}).refine(w=>w.opens<w.closes);
const menuFields={id:uuid.optional(),name:z.string().trim().min(1).max(100),name_hi:z.string().trim().min(1).max(100),display_order:z.number().int().min(0).max(100000),active:z.boolean()};
export const settingsInput=z.discriminatedUnion('kind',[
 z.object({kind:z.literal('salon'),name:z.string().trim().min(1).max(100),name_hi:z.string().trim().min(1).max(100),
 timezone:z.string().max(100),paused:z.boolean(),remote:z.boolean(),capacity:z.number().int().min(1).max(100),
 remote_limit:z.number().int().min(1).max(100),grace_minutes:z.number().int().min(1).max(60)}),
 z.object({kind:z.literal('category'),...menuFields}),
 z.object({kind:z.literal('shortcut'),...menuFields,service_id:uuid.nullable(),category_id:uuid.nullable()}).refine(v=>Boolean(v.service_id)!==Boolean(v.category_id)),
 z.object({kind:z.literal('intake'),paused:z.boolean()}),
 z.object({kind:z.literal('hours'),windows:z.array(z.object({weekday:z.number().int().min(0).max(6),window})).max(70)}),
 z.object({kind:z.literal('date-hours'),date:z.iso.date(),windows:z.array(window).max(10).nullable()}),
 z.object({kind:z.literal('service'),id:uuid.optional(),name:z.string().trim().min(1).max(100),name_hi:z.string().trim().min(1).max(100),
 category_id:uuid.nullable().optional(),display_order:menuFields.display_order.optional(),price_paise:z.number().int().min(0).max(2147483647).nullable().optional(),minutes:z.number().int().min(1).max(480),active:z.boolean()}),
 z.object({kind:z.literal('chair'),id:uuid.optional(),name:z.string().trim().min(1).max(100),skills:z.array(uuid).max(50).refine(xs=>new Set(xs).size===xs.length)}),
 z.object({kind:z.literal('board')})
]);
export async function configure(db:DB,s:Salon,input:z.infer<typeof settingsInput>) {
 switch(input.kind) {
 case 'salon': {
   try {new Intl.DateTimeFormat('en',{timeZone:input.timezone})} catch {assert(false,422,'invalid_timezone')}
   const zone=await db.query('select 1 from pg_timezone_names where name=$1',[input.timezone]);
   assert(zone.rowCount,422,'invalid_timezone');
   await db.query(`update salons set name=$2,name_hi=$3,timezone=$4,paused=$5,remote=$6,capacity=$7,remote_limit=$8,grace_minutes=$9 where id=$1`,
    [s.id,input.name,input.name_hi,input.timezone,input.paused,input.remote,input.capacity,input.remote_limit,input.grace_minutes]);
   break;
 }
 case 'intake':
   await db.query('update salons set paused=$2 where id=$1',[s.id,input.paused]);
   break;
 case 'hours':
   assert(new Set(input.windows.map(({weekday,window})=>weekday+':'+window.opens)).size===input.windows.length,422,'invalid_hours');
   await db.query('delete from salon_hours where salon_id=$1',[s.id]);
   for(const {weekday,window} of input.windows) await db.query('insert into salon_hours values($1,$2,$3,$4)',[s.id,weekday,window.opens,window.closes]);
   break;
 case 'date-hours':
   assert(!input.windows || new Set(input.windows.map(w=>w.opens)).size===input.windows.length,422,'invalid_hours');
   await db.query('delete from salon_date_hours where salon_id=$1 and local_date=$2',[s.id,input.date]);
   if(input.windows?.length===0) await db.query('insert into salon_date_hours values($1,$2,null,null)',[s.id,input.date]);
   for(const w of input.windows??[]) await db.query('insert into salon_date_hours values($1,$2,$3,$4)',[s.id,input.date,w.opens,w.closes]);
   break;
 case 'category':
 case 'shortcut': {
   const shortcut=input.kind==='shortcut';
   const table=shortcut?'shortcuts':'categories';
   const args=[s.id,input.name,input.name_hi,input.display_order,input.active];
   if(shortcut){
     const target=input.service_id?'services':'categories';
     assert((await db.query('select 1 from '+target+' where salon_id=$1 and id=$2',[s.id,input.service_id??input.category_id])).rowCount,422,'invalid_input');
   }
   const values=shortcut?[...args,input.service_id,input.category_id]:args;
   if(input.id){
     const result=await db.query('update '+table+' set name=$2,name_hi=$3,display_order=$4,active=$5'+(shortcut?',service_id=$6,category_id=$7':'')+' where salon_id=$1 and id=$'+(values.length+1),[...values,input.id]);
     assert(result.rowCount,404,'service_unavailable');
   }else await db.query('insert into '+table+'(salon_id,name,name_hi,display_order,active'+(shortcut?',service_id,category_id':'')+') values('+values.map((_,i)=>'$'+(i+1)).join(',')+')',values);
   break;
 }
 case 'service': {
   if(input.category_id)assert((await db.query('select 1 from categories where salon_id=$1 and id=$2',[s.id,input.category_id])).rowCount,422,'invalid_input');
   const values=[s.id,input.name,input.name_hi,input.minutes,input.active];
   if(input.id) {
     const result=await db.query('update services set name=$2,name_hi=$3,minutes=$4,active=$5,price_paise=case when $7::boolean then $8 else price_paise end,category_id=case when $9 then $10::uuid else category_id end,display_order=coalesce($11,display_order) where salon_id=$1 and id=$6',[...values,input.id,input.price_paise!==undefined,input.price_paise??null,input.category_id!==undefined,input.category_id??null,input.display_order??null]);
     assert(result.rowCount,404,'service_unavailable');
   } else await db.query('insert into services(salon_id,name,name_hi,minutes,active,price_paise,category_id,display_order) values($1,$2,$3,$4,$5,$6,$7,$8)',[...values,input.price_paise??null,input.category_id??null,input.display_order??null]);
   break;
 }
 case 'chair': {
   const floor=await state(db,s.id);
   assert(input.skills.every(id=>floor.services.some(service=>service.id===id)),422,'service_unavailable');
   let id=input.id;
   if(id) {
     const current=floor.chairs.find(chair=>chair.id===id);
     assert(current,404,'chair_unavailable');
     current.skills=input.skills;
     assert(floor.queue.every(t=>t.stage==='waiting'?floor.chairs.some(c=>eligible(c,t.services)):
       t.barber_id!==id||eligible(current,t.services)),409,'would_strand_ticket');
     await db.query('update barbers set name=$3 where salon_id=$1 and id=$2',[s.id,id,input.name]);
     await db.query('delete from barber_skills where salon_id=$1 and barber_id=$2',[s.id,id]);
   } else id=(await db.query('insert into barbers(salon_id,name) values($1,$2) returning id',[s.id,input.name])).rows[0].id;
   for(const skill of input.skills) await db.query('insert into barber_skills values($1,$2,$3)',[s.id,id,skill]);
   break;
 }
 case 'board': {
   const key=secret();
   await db.query('update salons set board_hash=$2 where id=$1',[s.id,hash(key)]);
   return {key};
 }
 }
 return {ok:true};
}
export async function metrics(db:DB,s:Salon,from:string,to:string) {
 const {rows:[row]}=await db.query(`with outcomes as (
   select t.*,extract(epoch from t.started_at-t.joined_at)/60 as wait,f.predicted,f.baseline
   from tickets t left join join_forecasts f on f.salon_id=t.salon_id and f.ticket_id=t.id
   where t.salon_id=$1 and (t.joined_at at time zone $4)::date between $2::date and $3::date)
 select count(*)::int as admissions,
 count(*) filter(where stage='completed')::int as completed,
 count(*) filter(where stage='cancelled')::int as cancelled,
 count(*) filter(where stage='no_show')::int as no_show,
 count(*) filter(where wait is not null)::int as started,
 count(*) filter(where wait is null or predicted is null)::int as excluded,
 avg(wait)::float as average_wait,
 count(predicted) filter(where wait is not null)::int as n,
 percentile_cont(0.5) within group(order by abs(wait-(predicted[1]+predicted[2])/2.0))::float as median_error,
 avg((wait between predicted[1] and predicted[2])::int)::float as coverage,
 count(baseline) filter(where wait is not null)::int as baseline_n,
 percentile_cont(0.5) within group(order by abs(wait-(baseline[1]+baseline[2])/2.0))::float as baseline_error,
 avg((wait between baseline[1] and baseline[2])::int)::float as baseline_coverage,
 count(*) filter(where channel='qr')::int as qr,
 count(*) filter(where channel='walk-in')::int as walk_in,
 count(*) filter(where channel='remote')::int as remote
 from outcomes`,[s.id,from,to,s.timezone]);
 const {rows:[quality]}=await db.query(`select count(*)::int as usable_timings from visit_samples v
   join tickets t on t.salon_id=v.salon_id and t.id=v.ticket_id
   where v.salon_id=$1 and not v.excluded and (t.joined_at at time zone $4)::date between $2::date and $3::date`,[s.id,from,to,s.timezone]);
 return {...row,...quality,demo:process.env.QUEUELESS_DEMO==='1'};
}
