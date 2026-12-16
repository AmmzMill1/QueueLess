import {createServer} from 'node:http';
import {spawn} from 'node:child_process';
import pg from 'pg';
import {provision,roles,users} from './fixture';
const connectionString=process.env.QUEUELESS_BROWSER_DATABASE;
if(!connectionString || !['127.0.0.1','localhost'].includes(new URL(connectionString).hostname))
 throw Error('Set QUEUELESS_BROWSER_DATABASE to a fresh disposable loopback database.');
const client=new pg.Client({connectionString});
await client.connect();
try{await provision(client,sql=>client.query(sql))}finally{await client.end()}
const expires_in=3600;
const password=process.env.DEMO_PASSWORD??'local-fixture-password';
const server=createServer(async(req,res)=>{
 let input='';
 for await(const chunk of req)input+=chunk;
 const send=(body:unknown,status=200)=>{
   res.writeHead(status,{'Content-Type':'application/json'});res.end(JSON.stringify(body));
 };
 if(req.url?.startsWith('/auth/v1/token?grant_type=password')){
   const {email,password:submitted}=JSON.parse(input);
   const n=roles.findIndex(role=>role+'@queueless.test'===email);
   if(n>=0&&submitted===password){
     send({access_token:'fixture-'+n,refresh_token:'refresh-'+n,expires_in,token_type:'bearer',user:{id:users[n],email}});return;
   }
 }
 if(req.url==='/auth/v1/user'){
   const n=/^Bearer fixture-(0)$/.exec(req.headers.authorization??'')?.[1];
   if(n!==undefined){send({id:users[+n],email:roles[+n]+'@queueless.test'});return}
 }
 send({message:'Invalid fixture credentials'},401);
});
server.listen(3311,'127.0.0.1');
const mode=process.env.QUEUELESS_E2E_PRODUCTION==='1'?['start']:['dev','--webpack'];
const web=spawn(process.execPath,['node_modules/next/dist/bin/next',...mode,'-p','3310','-H','localhost'],{
 stdio:'inherit',env:{...process.env,DATABASE_URL:connectionString,APP_ORIGIN:'http://localhost:3310',APP_SECRET:'78'.repeat(32),
   SUPABASE_URL:'http://127.0.0.1:3311',SUPABASE_PUBLISHABLE_KEY:'test-fixture',SUPABASE_JWT_SECRET:'',QUEUELESS_DEMO:'1'}
});
web.on('exit',code=>{server.close();process.exitCode=code??1});
process.on('SIGTERM',()=>{web.kill();server.close()});
