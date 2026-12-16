import {createClient} from '@supabase/supabase-js';
import {seedCatalog} from './catalog.mjs';
import pg from 'pg';
if(process.env.QUEUELESS_DEMO!=='1' || !['localhost','127.0.0.1'].includes(new URL(process.env.SUPABASE_URL).hostname) ||
   !['localhost','127.0.0.1'].includes(new URL(process.env.DATABASE_URL).hostname)) throw Error('Enable QUEUELESS_DEMO=1 on a local instance.');
const auth=createClient(process.env.SUPABASE_URL,process.env.SUPABASE_SECRET_KEY,{auth:{persistSession:false}});
const password=process.env.DEMO_PASSWORD;
if(!password || password.length<12) throw Error('Set DEMO_PASSWORD to at least 12 characters.');
const email='owner@queueless.test';
 const {data,error}=await auth.auth.admin.listUsers({page:1,perPage:1000});
 if(error) throw error;
 let user=data.users.find(candidate=>candidate.email===email);
 if(!user) {
   const result=await auth.auth.admin.createUser({email,password,email_confirm:true});
   if(result.error) throw result.error;
   user=result.data.user;
 }

const db=new pg.Client({connectionString:process.env.DATABASE_URL});
await db.connect();
try {
 await db.query('begin');
 const salon='00000000-0000-4000-8000-000000000001';
 const chairs=['00000000-0000-4000-8001-000000000001','00000000-0000-4000-8001-000000000002'];
 const services=['00000000-0000-4000-8002-000000000001','00000000-0000-4000-8002-000000000002','00000000-0000-4000-8002-000000000003','00000000-0000-4000-8002-000000000004'];
 await db.query("insert into salons(id,slug,name,name_hi,remote) values($1,'demo','QueueLess Demo Salon','क्यूलेस डेमो सैलून',true) on conflict do nothing",[salon]);
 await db.query("insert into salon_hours select $1, day, '00:00', '24:00' from generate_series(0,6) day on conflict do nothing",[salon]);
 const {rows:[location]}=await db.query('select catalog_seeded from salons where id=$1 for update',[salon]);
 if(!location.catalog_seeded){
 for(const [i,[name,hi,minutes]] of [['Regular haircut','साधारण हेयरकट',20],['Beard trim','दाढ़ी ट्रिम',10],['Head massage','सिर की मालिश',15],['Hair colouring','बालों की रंगाई',45]].entries()) {
   await db.query('insert into services(salon_id,id,name,name_hi,minutes,price_paise,display_order) values($1,$2,$3,$4,$5,$6,$7) on conflict do nothing',[salon,services[i],name,hi,minutes,[25000,10000,null,0][i],[10,20,50,40][i]]);
 }
 for(const [i,name] of ['Asha','Ravi'].entries()){
   await db.query("insert into barbers(salon_id,id,name,availability) values($1,$2,$3,'available') on conflict do nothing",[salon,chairs[i],name]);
   for(const skill of (i===0?services:[services[1],services[2]])) await db.query('insert into barber_skills values($1,$2,$3) on conflict do nothing',[salon,chairs[i],skill]);
 }
 }
 await db.query("insert into memberships(salon_id,user_id,role) values($1,$2,'owner') on conflict do nothing",[salon,user.id]);
 await seedCatalog(db,salon);
 await db.query('commit');
 console.log('Demo salon ready at /join/demo. Owner sign-in: owner@queueless.test.');
} catch(error) {await db.query('rollback');throw error}
finally {await db.end()}
