import {PGlite} from '@electric-sql/pglite';
import {readFileSync,readdirSync} from 'node:fs';
import assert from 'node:assert/strict';
const db=new PGlite();
await db.exec(`create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;create schema storage;
create table auth.users(id uuid primary key);
create table auth.identities(user_id uuid,provider_id text,provider text);
create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;
create table storage.buckets(id text primary key,name text,public boolean,file_size_limit bigint,allowed_mime_types text[]);
create table storage.objects(id uuid,bucket_id text);
alter table storage.objects enable row level security;
grant usage on schema public,auth,storage to anon,authenticated,service_role;
grant execute on function auth.uid() to authenticated;
`);
for(const f of readdirSync('supabase/migrations').filter(f=>f.endsWith('.sql')))await db.exec(readFileSync('supabase/migrations/'+f,'utf8'));
const owner='00000000-0000-0000-0000-000000000001',stranger='00000000-0000-0000-0000-000000000002',support='00000000-0000-0000-0000-000000000003';
await db.exec(`insert into auth.users values('${owner}'),('${stranger}'),('${support}');insert into auth.identities values('${owner}','123456789012345678','discord'),('${stranger}','223456789012345678','discord'),('${support}','323456789012345678','discord');insert into public.installation values(true,'423456789012345678','123456789012345678');insert into public.staff(user_id,role) values('${support}','support');insert into public.dashboard_members(discord_id) values('323456789012345678');`);
let count=0;
async function test(name,fn){await fn();count++;console.log('PASS',name)}
async function as(user,fn){await db.exec(`set role authenticated;select set_config('request.jwt.claim.sub','${user}',false);`);try{return await fn()}finally{await db.exec('reset role')}}
await test('Migration: RLS auf allen öffentlichen Tabellen',async()=>{const r=await db.query(`select relname from pg_class c join pg_namespace n on n.oid=c.relnamespace where n.nspname='public' and c.relkind='r' and not relrowsecurity`);assert.equal(r.rows.length,0)});
await test('Fremder Discord-Login hat keine Rolle',()=>as(stranger,async()=>assert.equal((await db.query('select public.my_access() role')).rows[0].role,null)));
await test('Fremder darf keine Konfiguration anlegen',()=>as(stranger,()=>assert.rejects(db.exec("insert into records(kind,name) values('settings','Angriff')"))));
await test('Fremder darf keine Bot-Aktion auslösen',()=>as(stranger,()=>assert.rejects(db.query("select enqueue_action('backup','{}')"))));
await test('Owner wird aus Provider-Identität ermittelt',()=>as(owner,async()=>assert.equal((await db.query('select my_access() role')).rows[0].role,'owner')));
let id;
await test('Owner speichert und Audit wird geschrieben',()=>as(owner,async()=>{id=(await db.query("insert into records(kind,name,data) values('settings','Test','{}') returning id")).rows[0].id;assert.ok((await db.query('select * from audit_log')).rows.length)}));
await test('Konfiguration ist für Fremde unsichtbar',()=>as(stranger,async()=>assert.equal((await db.query('select * from records')).rows.length,0)));
await test('Support darf Sicherheit nicht verändern',()=>as(support,async()=>{assert.equal((await db.query(`update records set data='{"enabled":false}' where id='${id}' returning *`)).rows.length,0);await assert.rejects(db.query("select enqueue_action('moderate','{}')"))}));
await test('Unfertige Rechtstexte verhindern Veröffentlichung',()=>as(owner,async()=>{const r=await db.query("insert into records(kind,name,data) values('website_draft','Site','{}') returning id");await assert.rejects(db.query(`select publish_website('${r.rows[0].id}')`))}));
await test('Geprüfte Website wird öffentlich lesbar',async()=>{await as(owner,async()=>{const r=await db.query(`insert into records(kind,name,data) values('website_draft','Site','{"imprint":"Vollständige geprüfte rechtliche Angaben für den Test","privacy":"Vollständige geprüfte Datenschutzhinweise für den Test","legal_confirmed":true}') returning id`);await db.query(`select publish_website('${r.rows[0].id}')`)});await db.exec('set role anon');assert.equal((await db.query('select * from website_public')).rows.length,1);await assert.rejects(db.query('select * from tickets'));await db.exec('reset role')});
await test('Ratenlimit für Bot-Aktionen',()=>as(owner,async()=>{for(let i=0;i<10;i++)await db.query("select enqueue_action('backup','{}')");await assert.rejects(db.query("select enqueue_action('backup','{}')"))}));
await test('Atomare Worker-Übernahme',async()=>{await db.exec('set role service_role');const a=await db.query('select * from claim_actions()');assert.equal(a.rows.length,5);const b=await db.query('select * from claim_actions()');assert.equal(b.rows.length,5);assert.equal(a.rows.some(x=>b.rows.some(y=>y.id===x.id)),false);await db.exec('reset role')});
await test('Worker-RPC für Browser gesperrt',()=>as(owner,()=>assert.rejects(db.query('select * from claim_actions()'))));
await test('Private Bucket ist nicht öffentlich',async()=>assert.equal((await db.query('select public from storage.buckets')).rows[0].public,false));
await test('Datensatztyp bleibt unveränderlich',()=>as(owner,()=>assert.rejects(db.query(`update records set kind='orders' where id='${id}'`))));
await test('Portfolio ohne Zustimmung wird bereits serverseitig entfernt',()=>as(owner,async()=>{const r=await db.query(`insert into records(kind,name,data) values('website_draft','Portfolio','{"imprint":"Vollständige geprüfte rechtliche Angaben für den Test","privacy":"Vollständige geprüfte Datenschutzhinweise für den Test","legal_confirmed":true,"portfolio":[{"name":"privat","published":true,"consent":false},{"name":"öffentlich","published":true,"consent":true}]}') returning id`);await db.query(`select publish_website('${r.rows[0].id}')`);assert.deepEqual((await db.query('select content from website_public')).rows[0].content.portfolio.map(p=>p.name),['öffentlich'])}));
await test('Kundenbewertung: Auftrag, Einwilligung, Freigabe und Bearbeitung',async()=>{
 await db.exec("select set_config('request.jwt.claim.sub','',false)");
 const customer=(await db.query(`insert into records(kind,name,data) values('customers','Kunde','{"discord_id":"223456789012345678"}') returning id`)).rows[0].id;
 const order=(await db.query(`insert into records(kind,name,data) values('orders','Auftrag','{"customer_id":"${customer}","status":"Abgeschlossen"}') returning id`)).rows[0].id;
 const data={order_id:order,discord_id:'223456789012345678',stars:1,feedback:'Kritisches Feedback',service:'Discord',consent:true,approved:false};
 const review=(await db.query("insert into records(kind,name,data) values('reviews','Kundenfeedback',$1) returning id",[JSON.stringify(data)])).rows[0].id;
 assert.equal((await db.query('select * from public_reviews')).rows.length,0);
 await as(owner,async()=>{await db.query(`update records set data=jsonb_set(data,'{approved}','true') where id='${review}'`);assert.equal((await db.query('select stars from public_reviews')).rows[0].stars,1);await assert.rejects(db.query(`update records set data=jsonb_set(data,'{feedback}','"Manipulation"') where id='${review}'`))});
 await db.exec("select set_config('request.jwt.claim.sub','',false)");
 await assert.rejects(db.query("insert into records(kind,name,data) values('reviews','Doppelt',$1)",[JSON.stringify(data)]));
 await assert.rejects(db.query("insert into records(kind,name,data) values('reviews','Fremd',$1)",[JSON.stringify({...data,order_id:'00000000-0000-0000-0000-000000000099'})]));
 await db.query(`update records set data=jsonb_set(data,'{consent}','false') where id='${review}'`);
 assert.equal((await db.query('select * from public_reviews')).rows.length,0);
});
await test('Neue Review-Aktion bleibt Owner/Admin vorbehalten',()=>as(support,()=>assert.rejects(db.query("select enqueue_action('application_review','{}')"))));
await test('Ticketreservierung ist für Browser gesperrt',()=>as(owner,()=>assert.rejects(db.query("select reserve_ticket('123456789012345678','00000000-0000-0000-0000-000000000001')"))));
await test('Ticketreservierung erlaubt mehrere unabhängige Tickets',async()=>{
 const cat=(await db.query("insert into records(kind,name,data) values('ticket_categories','Test','{\"enabled\":true,\"max_open\":1}') returning id")).rows[0].id;
 await db.exec('set role service_role');
 try{
  const args=['123456789012345678',cat];
  const r=await db.query('select (reserve_ticket($1,$2)).status as status',args);
  assert.equal(r.rows[0].status,'opening');
  const second=await db.query('select (reserve_ticket($1,$2)).id as id',args);
  assert.ok(second.rows[0].id);
  assert.equal(Number((await db.query("select count(*) as n from tickets where user_id=$1 and category_id=$2 and status='opening'",args)).rows[0].n),2);
  await assert.rejects(db.query('select reserve_ticket($1,$2)',['invalid',cat]));
 }finally{await db.exec('reset role')}
});
await test('Support sieht nur ausdrücklich freigegebene Ticketkategorien',async()=>{
 const cat=(await db.query("insert into records(kind,name,data) values('ticket_categories','Privat','{}') returning id")).rows[0].id;
 const ticket=(await db.query("insert into tickets(user_id,category_id,status) values('123456789012345678',$1,'open') returning id",[cat])).rows[0].id;
 await as(support,async()=>{
  assert.equal((await db.query('select * from tickets where id=$1',[ticket])).rows.length,0);
  await assert.rejects(db.query("select enqueue_action('ticket_claim',$1)",[JSON.stringify({ticket_id:ticket})]));
 });
 await db.query("update records set data=$1 where id=$2",[JSON.stringify({dashboard_support_ids:[support]}),cat]);
 await as(support,async()=>{
  assert.equal((await db.query('select * from tickets where id=$1',[ticket])).rows.length,1);
  assert.equal((await db.query("select enqueue_action('ticket_claim',$1) as id",[JSON.stringify({ticket_id:ticket})])).rows.length,1);
 });
});
await test('Ticket-Details bleiben Owner/Admin vorbehalten',()=>as(support,()=>assert.rejects(db.query("select enqueue_action('ticket_manage','{}')"))));
await test('LiveryLab: Moduleinstellungen eindeutig je Modul',()=>as(owner,async()=>{await db.query("insert into records(kind,name,data) values('module_settings','levels','{\"enabled\":true}')");await assert.rejects(db.query("insert into records(kind,name,data) values('module_settings','levels','{}')"))}));
await test('LiveryLab: Banner für Editor speicherbar, für Support unsichtbar',async()=>{const editor='00000000-0000-0000-0000-000000000004';await db.exec(`insert into auth.users values('${editor}');insert into auth.identities values('${editor}','523456789012345678','discord');insert into public.staff(user_id,role) values('${editor}','editor');insert into public.dashboard_members(discord_id) values('523456789012345678');`);await as(editor,async()=>{await db.query("insert into records(kind,name,data) values('banners','Ticket','{\"url\":\"https://example.org/a.png\"}')");assert.equal((await db.query("select * from records where kind='banners'")).rows.length,1);await assert.rejects(db.query("insert into records(kind,name,data) values('module_settings','x','{}')"))});await as(support,async()=>assert.equal((await db.query("select * from records where kind='banners'")).rows.length,0))});
await test('LiveryLab: XP, Vorschläge und Fälle nur für Owner/Admin lesbar, nie für Browser schreibbar',async()=>{await db.exec('set role service_role');await db.query("insert into member_xp(user_id,xp,level) values('123456789012345678',120,1)");await db.query("insert into suggestions(user_id,title,content) values('123456789012345678','Idee','Mehr Emojis')");await db.query("insert into mod_cases(user_id,moderator_id,action,reason) values('223456789012345678','123456789012345678','warn','Test')");await db.exec('reset role');await as(stranger,async()=>{assert.equal((await db.query('select * from member_xp')).rows.length,0);assert.equal((await db.query('select * from mod_cases')).rows.length,0)});await as(owner,async()=>{assert.equal((await db.query('select * from member_xp')).rows.length,1);await assert.rejects(db.query("update member_xp set xp=999999"))});await as(support,async()=>{assert.equal((await db.query('select * from suggestions')).rows.length,1);assert.equal((await db.query('select * from mod_cases')).rows.length,0)})});
await test('LiveryLab: neue Modulaktionen nur Owner/Admin',async()=>{await db.exec("delete from actions");await as(owner,async()=>{assert.ok((await db.query("select enqueue_action('module_publish','{\"module\":\"suggestions\"}') id")).rows[0].id)});await as(support,()=>assert.rejects(db.query("select enqueue_action('suggestion_decide','{}')")))});
await test('Dashboard-Rolle: ohne Discord-Rolle kein Zugriff, mit Rolle Admin',async()=>{const u='00000000-0000-0000-0000-000000000005',v='00000000-0000-0000-0000-000000000006';await db.exec(`insert into auth.users values('${u}'),('${v}');insert into auth.identities values('${u}','623456789012345678','discord'),('${v}','723456789012345678','discord');insert into public.staff(user_id,role) values('${u}','admin');`);await as(u,async()=>assert.equal((await db.query('select my_access() role')).rows[0].role,null));await as(v,async()=>assert.equal((await db.query('select my_access() role')).rows[0].role,null));await db.exec("insert into public.dashboard_members(discord_id) values('623456789012345678'),('723456789012345678')");await as(u,async()=>assert.equal((await db.query('select my_access() role')).rows[0].role,'admin'));await as(v,async()=>assert.equal((await db.query('select my_access() role')).rows[0].role,'admin'));await as(owner,async()=>assert.equal((await db.query('select my_access() role')).rows[0].role,'owner'));await db.exec('set role service_role');assert.equal((await db.query(`select worker_access('${v}') r`)).rows[0].r,'admin');await db.exec('reset role');await db.exec("delete from public.dashboard_members where discord_id='723456789012345678'");await as(v,async()=>assert.equal((await db.query('select my_access() role')).rows[0].role,null))});
await test('Kundennummern: stabil, eindeutig, nur für den Bot',async()=>{await db.exec('set role service_role');const a=(await db.query("select assign_customer_number('123456789012345678') n")).rows[0].n;const b=(await db.query("select assign_customer_number('123456789012345678') n")).rows[0].n;const c=(await db.query("select assign_customer_number('223456789012345678') n")).rows[0].n;assert.equal(a,b);assert.notEqual(a,c);assert.match(a,/^LL-\d{5}$/);await assert.rejects(db.query("select assign_customer_number('x')"));await db.exec('reset role');await as(owner,async()=>{await assert.rejects(db.query("select assign_customer_number('323456789012345678')"));assert.equal((await db.query('select * from shop_customers')).rows.length,2)});await as(stranger,async()=>assert.equal((await db.query('select * from shop_customers')).rows.length,0))});
await test('Owner-Rolle: Partner erhält Owner-Rechte, Entzug wirkt sofort',async()=>{const w='00000000-0000-0000-0000-000000000007';await db.exec(`insert into auth.users values('${w}');insert into auth.identities values('${w}','823456789012345678','discord');insert into public.staff(user_id,role) values('${w}','support');insert into public.dashboard_members(discord_id,level) values('823456789012345678','owner');`);await as(w,async()=>{assert.equal((await db.query('select my_access() role')).rows[0].role,'owner');assert.ok((await db.query('select * from dashboard_members')).rows.length>0)});await db.exec('set role service_role');assert.equal((await db.query(`select worker_access('${w}') r`)).rows[0].r,'owner');await db.exec('reset role');await db.exec("update public.dashboard_members set level='admin' where discord_id='823456789012345678'");await as(w,async()=>assert.equal((await db.query('select my_access() role')).rows[0].role,'support'));await assert.rejects(db.query("update public.dashboard_members set level='root'"))});
console.log(`${count} Datenbanktests erfolgreich (PostgreSQL/PGlite; Auth und Storage sind Test-Stubs).`);await db.close();
