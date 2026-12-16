import {Pool, type PoolClient} from 'pg';
export type DB = Pick<PoolClient,'query'>;
const globalPool = globalThis as typeof globalThis & {queuePool?:Pool};
export function pool() {
 if(!process.env.DATABASE_URL) throw new Error('DATABASE_URL is required');
 return globalPool.queuePool ??= new Pool({connectionString:process.env.DATABASE_URL,max:10});
}
export async function transaction<T>(operation:(db:DB)=>Promise<T>, write=false) {
 const client=await pool().connect();
 try {
   await client.query(write?'begin':'begin isolation level repeatable read read only');
   const result=await operation(client);
   await client.query('commit');
   return result;
 } catch(error) {
   await client.query('rollback');
   throw error;
 } finally {client.release()}
}
