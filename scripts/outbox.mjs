import pg from 'pg';

const pool = new pg.Pool({connectionString:process.env.DATABASE_URL,max:1});
let stopping = false;
let cleanupAt = 0;
process.on('SIGINT',()=>{stopping=true});
process.on('SIGTERM',()=>{stopping=true});
pool.on('error',error=>console.error('Idle database connection closed.',error.code??error.name));

while(!stopping) {
 let db;
 let discardConnection = false;
 try {
   db = await pool.connect();
   await db.query('begin');
   const {rows} = await db.query(
     'select salon_id,revision from revision_outbox where published_at is null order by created_at limit 100 for update skip locked'
   );
   for(const {salon_id,revision} of rows) {
     await db.query("select realtime.send(jsonb_build_object('revision',$1::text),'revision',$2,true)",[revision,'queueless:'+salon_id]);
     await db.query('update revision_outbox set published_at=now() where salon_id=$1 and revision=$2',[salon_id,revision]);
   }
   const clean = Date.now()>=cleanupAt;
   if(clean) {
     await db.query("delete from revision_outbox where published_at<now()-interval '1 day'");
     await db.query('delete from request_keys where expires<=now()');
     await db.query("delete from admission_attempts where at<now()-interval '1 minute'");
   }
   await db.query('commit');
   if(clean) cleanupAt=Date.now()+60000;
 } catch(error) {
   if(db) {
     try {await db.query('rollback')}
     catch {discardConnection=true}
   }
   console.error('Revision publication failed, retrying.',error.code??error.name);
 } finally {
   db?.release(discardConnection);
 }
 await new Promise(resolve=>setTimeout(resolve,500));
}

await pool.end();
