import {createClient} from '@supabase/supabase-js';
const env=(import.meta as any).env;
export const configured=!!(env.VITE_SUPABASE_URL&&env.VITE_SUPABASE_PUBLISHABLE_KEY);
export const db=configured?createClient(env.VITE_SUPABASE_URL,env.VITE_SUPABASE_PUBLISHABLE_KEY,{auth:{flowType:'pkce',detectSessionInUrl:true,persistSession:true}}):null;
export function check<T>(r:{data:T|null;error:any}):T{if(r.error)throw new Error(r.error.message);return r.data as T;}
export async function enqueue(action:string,payload:object){if(!db)throw Error('Supabase nicht konfiguriert');return check(await db.rpc('enqueue_action',{p_action:action,p_payload:payload}));}
export function safeUrl(value:string){try {const url=new URL(value);return url.protocol==='https:'?url.href:undefined;}catch{return undefined;}}
