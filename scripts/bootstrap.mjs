import pg from 'pg';
const [slug,name,nameHi,ownerId]=process.argv.slice(2);
if(!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(slug??'')||!name||!nameHi||!/^[0-9a-f-]{36}$/i.test(ownerId??'')){
 console.error('Usage: pnpm bootstrap <slug> <English name> <Hindi name> <existing auth user UUID>');
 process.exit(1);
}
const db=new pg.Client({connectionString:process.env.DATABASE_URL});
await db.connect();
try {
 await db.query('begin');
 const {rows:[salon]}=await db.query('insert into salons(slug,name,name_hi,paused) values($1,$2,$3,true) returning id',[slug,name,nameHi]);
 await db.query("insert into memberships(salon_id,user_id,role) values($1,$2,'owner')",[salon.id,ownerId]);
 await db.query('commit');
 console.log('Salon created. Sign in at /staff to configure opening hours, services and barbers before enabling intake.');
} catch(error) {
 await db.query('rollback');
 throw error;
} finally {await db.end()}
