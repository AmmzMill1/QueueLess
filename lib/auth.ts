import {createClient} from '@supabase/supabase-js';
import {createHmac} from 'node:crypto';
import {cookies} from 'next/headers';

export function auth() {
 const url=process.env.SUPABASE_URL, key=process.env.SUPABASE_PUBLISHABLE_KEY;
 if(!url || !key) throw Error('Configure Supabase URL and publishable key');
 return createClient(url,key,{auth:{persistSession:false,autoRefreshToken:false,detectSessionInUrl:false}});
}
export const cookieAttrs={httpOnly:true,sameSite:'strict' as const,path:'/',secure:process.env.APP_ORIGIN?.startsWith('https:')??false};
export async function userId() {
 const jar=await cookies();
 const token=jar.get('ql_access')?.value;
 if(!token) return null;
 const {data}=await auth().auth.getUser(token);
 return data.user?.id??null;
}
export function hintAccess(salonId:string) {
 const signing=process.env.SUPABASE_JWT_SECRET;
 if(!signing || !process.env.SUPABASE_URL || !process.env.SUPABASE_PUBLISHABLE_KEY) return null;
 const topic='queueless:'+salonId;
 const header=Buffer.from(JSON.stringify({alg:'HS256',typ:'JWT'})).toString('base64url');
 const body=Buffer.from(JSON.stringify({role:'authenticated',aud:'authenticated',ql_topic:topic,
   exp:Math.floor(Date.now()/1000)+120})).toString('base64url');
 const token=header+'.'+body+'.'+createHmac('sha256',signing).update(header+'.'+body).digest('base64url');
 return {topic,token,url:process.env.SUPABASE_URL,key:process.env.SUPABASE_PUBLISHABLE_KEY};
}
