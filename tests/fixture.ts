import {readFile} from 'node:fs/promises';
import type {DB} from '../lib/db';
export const sid='00000000-0000-4000-8000-000000000001';
export const other='00000000-0000-4000-8000-000000000002';
export const chairs=['00000000-0000-4000-8001-000000000001','00000000-0000-4000-8001-000000000002'];
export const services=['00000000-0000-4000-8002-000000000001','00000000-0000-4000-8002-000000000002','00000000-0000-4000-8002-000000000003'];
export const users=['00000000-0000-4000-8003-000000000001','00000000-0000-4000-8003-000000000002','00000000-0000-4000-8003-000000000003','00000000-0000-4000-8003-000000000004'];
export const roles=['owner'];
export async function provision(db:DB,exec:(sql:string)=>Promise<unknown>){
 await exec(`do $$ begin create role anon; exception when duplicate_object then null; end $$;
    do $$ begin create role authenticated; exception when duplicate_object then null; end $$;
    create schema auth; create table auth.users(id uuid primary key,email text);
    create function auth.jwt() returns jsonb language sql as $$ select '{}'::jsonb $$;
    create schema realtime;
    create table realtime.messages(extension text);
    alter table realtime.messages enable row level security;
    create function realtime.topic() returns text language sql as $$ select ''::text $$;`);
 for(const file of ['20261128000100_foundation.sql','20261128000200_revision_hints.sql','20261203000100_prices.sql','20261203000200_service_display_order.sql','20261204000100_owner_access.sql','20261204000200_catalog.sql']){
   await exec(await readFile('supabase/migrations/'+file,'utf8'));
 }
 await db.query('insert into salons(id,slug,name,name_hi,remote) values($1,\'demo\',\'Demo salon\',\'डेमो सैलून\',true),($2,\'other\',\'Other salon\',\'दूसरा सैलून\',false)',[sid,other]);
 await db.query("insert into salon_hours select $1, day, '00:00', '24:00' from generate_series(0,6) day",[sid]);
 for(const [i,name] of ['Asha','Ravi'].entries()) await db.query("insert into barbers(salon_id,id,name,availability) values($1,$2,$3,'available')",[sid,chairs[i],name]);
 for(const [i,[name,hi,minutes]] of [['Regular haircut','साधारण हेयरकट',20],['Beard trim','दाढ़ी ट्रिम',10],['Head massage','सिर की मालिश',15]].entries()){
   await db.query('insert into services(salon_id,id,name,name_hi,minutes,price_paise,display_order) values($1,$2,$3,$4,$5,$6,$7)',[sid,services[i],name,hi,minutes,[25000,10000,null][i],[10,20,50][i]]);
   await db.query('insert into barber_skills values($1,$2,$3)',[sid,chairs[0],services[i]]);
   if(i!==0)await db.query('insert into barber_skills values($1,$2,$3)',[sid,chairs[1],services[i]]);
 }
 await db.query('insert into auth.users values($1,$2)',[users[0],'owner@queueless.test']);
 await db.query("insert into memberships(salon_id,user_id,role) values($1,$2,'owner')",[sid,users[0]]);
}
