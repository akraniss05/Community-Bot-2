-- Single server. Fill installation row through SQL only, never through the browser.
create schema if not exists private;
revoke all on schema private from public;
create table public.installation (id boolean primary key default true check(id), guild_id text not null check(guild_id ~ '^[0-9]{15,22}$'), owner_discord_id text not null check(owner_discord_id ~ '^[0-9]{15,22}$'));
alter table public.installation enable row level security;
create table public.staff (user_id uuid primary key references auth.users(id) on delete cascade, role text not null check(role in ('admin','support','editor')), created_at timestamptz default now());
alter table public.staff enable row level security;
-- Discord provider identity is server-managed by GoTrue. Do not use user_metadata.
create function private.access_level() returns text language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from auth.identities i join public.installation s on i.provider_id=s.owner_discord_id where i.user_id=auth.uid() and i.provider='discord') then 'owner'
 else (select s.role from public.staff s where s.user_id=auth.uid() and exists(select 1 from auth.identities i where i.user_id=auth.uid() and i.provider='discord')) end;
$$;
revoke all on function private.access_level() from public;
grant usage on schema private to authenticated;
grant execute on function private.access_level() to authenticated;
create function public.my_access() returns text language sql stable security invoker set search_path='' as $$ select private.access_level(); $$;
revoke all on function public.my_access() from public;
grant execute on function public.my_access() to authenticated;
create policy staff_owner on public.staff for all to authenticated using(private.access_level()='owner') with check(private.access_level()='owner');
create policy install_read on public.installation for select to authenticated using(private.access_level() is not null);
create table public.records (
 id uuid primary key default gen_random_uuid(), kind text not null check(kind in ('welcome','goodbye','ticket_categories','panels','forms','announcements','news','polls','statistics','customers','orders','reviews','roles','moderation','security','logs','settings','modules','website_draft','backups','media','applications','templates')),
 name text not null check(length(name) between 1 and 200), data jsonb not null default '{}' check(jsonb_typeof(data)='object'),
 version integer not null default 1, created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
create index records_kind on public.records(kind,updated_at desc);
alter table public.records enable row level security;
create policy records_read on public.records for select to authenticated using(private.access_level() in ('owner','admin') or (private.access_level()='support' and kind in ('ticket_categories','customers','orders','reviews','applications','forms','logs')) or (private.access_level()='editor' and kind in ('website_draft','panels','templates','announcements','news','media')));
create policy records_write on public.records for all to authenticated using(private.access_level() in ('owner','admin') or (private.access_level()='support' and kind in ('customers','orders','applications')) or (private.access_level()='editor' and kind in ('website_draft','panels','templates','announcements','news','media'))) with check(private.access_level() in ('owner','admin') or (private.access_level()='support' and kind in ('customers','orders','applications')) or (private.access_level()='editor' and kind in ('website_draft','panels','templates','announcements','news','media')));
create table public.audit_log(id bigint generated always as identity primary key, actor uuid, operation text not null, resource text not null, created_at timestamptz not null default now());
alter table public.audit_log enable row level security;
create policy audit_read on public.audit_log for select to authenticated using(private.access_level() in ('owner','admin'));
create function private.audit_record() returns trigger language plpgsql security definer set search_path='' as $$ begin
 insert into public.audit_log(actor,operation,resource) values(auth.uid(),TG_OP,coalesce(new.id,old.id)::text);
 if TG_OP='UPDATE' then new.updated_at=now();new.version=old.version+1;end if;
 if TG_OP='DELETE' then return old;end if;return new;end $$;
create trigger record_audit before insert or update or delete on public.records for each row execute function private.audit_record();
create table public.actions(id uuid primary key default gen_random_uuid(), actor uuid not null references auth.users(id), action text not null check(action in ('publish_panel','test_panel','ticket_close','ticket_reopen','ticket_claim','moderate','backup','restore','publish_announcement','sync_commands')), payload jsonb not null, status text not null default 'pending' check(status in ('pending','running','done','failed')), result text, created_at timestamptz not null default now(), started_at timestamptz, finished_at timestamptz);
create index pending_actions on public.actions(created_at) where status='pending';
alter table public.actions enable row level security;
create policy actions_read on public.actions for select to authenticated using(private.access_level() in ('owner','admin') or actor=auth.uid());
create function public.enqueue_action(p_action text,p_payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
 declare v_id uuid;v_role text;begin
 v_role=private.access_level();
 if v_role is null or not (v_role in ('owner','admin') or (v_role='support' and p_action in ('ticket_close','ticket_reopen','ticket_claim')) or (v_role='editor' and p_action in ('publish_panel','test_panel','publish_announcement'))) then raise exception 'Nicht autorisiert';end if;
 if pg_column_size(p_payload)>65536 then raise exception 'Aktion zu groß';end if;
 perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
 if (select count(*) from public.actions where actor=auth.uid() and created_at>now()-interval '1 minute')>=10 then raise exception 'Maximal 10 Aktionen pro Minute';end if;
 insert into public.actions(actor,action,payload) values(auth.uid(),p_action,p_payload) returning id into v_id;return v_id;end $$;
revoke all on function public.enqueue_action(text,jsonb) from public;
grant execute on function public.enqueue_action(text,jsonb) to authenticated;
create function public.worker_access(p_user uuid) returns text language sql stable security definer set search_path='' as $$
 select case when exists(select 1 from auth.identities i join public.installation s on s.owner_discord_id=i.provider_id where i.user_id=p_user and i.provider='discord') then 'owner' else (select role from public.staff where user_id=p_user and exists(select 1 from auth.identities where user_id=p_user and provider='discord')) end $$;
revoke all on function public.worker_access(uuid) from public,anon,authenticated;
grant execute on function public.worker_access(uuid) to service_role;
create function public.claim_actions() returns setof public.actions language sql security definer set search_path='' as $$
 update public.actions set status='running',started_at=now() where id in (select id from public.actions where status='pending' order by created_at for update skip locked limit 5) returning *; $$;
revoke all on function public.claim_actions() from public,anon,authenticated;
grant execute on function public.claim_actions() to service_role;
create table public.tickets(id bigint generated always as identity primary key, user_id text not null, channel_id text unique, category_id uuid references public.records(id), status text not null default 'open' check(status in ('opening','open','claimed','closed','archived')), assigned_to text, priority text not null default 'normal', close_reason text, created_at timestamptz default now(), closed_at timestamptz);
create index tickets_user on public.tickets(user_id,status);
alter table public.tickets enable row level security;
create policy tickets_team on public.tickets for select to authenticated using(private.access_level() in ('owner','admin','support'));
create table public.ticket_messages(id bigint generated always as identity primary key,ticket_id bigint references public.tickets(id) on delete cascade, author_id text not null, content text not null, created_at timestamptz default now());
alter table public.ticket_messages enable row level security;
create policy messages_team on public.ticket_messages for select to authenticated using(private.access_level() in ('owner','admin','support'));
create table public.transcripts(id uuid primary key default gen_random_uuid(),ticket_id bigint references public.tickets(id),path text not null,created_at timestamptz default now());
alter table public.transcripts enable row level security;
create policy transcripts_team on public.transcripts for select to authenticated using(private.access_level() in ('owner','admin','support'));
create table public.votes(poll_id uuid references public.records(id) on delete cascade,user_id text not null,choices jsonb not null,primary key(poll_id,user_id));
alter table public.votes enable row level security;
create policy votes_team on public.votes for select to authenticated using(private.access_level() in ('owner','admin'));
create table public.application_sessions(id uuid primary key default gen_random_uuid(),form_id uuid references public.records(id),user_id text not null,answers jsonb not null default '{}',page integer not null default 0,status text not null default 'draft' check(status in ('draft','submitted','accepted','rejected','question','interview')),created_at timestamptz default now(),unique(form_id,user_id));
alter table public.application_sessions enable row level security;
create policy applications_team on public.application_sessions for select to authenticated using(private.access_level() in ('owner','admin','support'));
create table public.heartbeat(id boolean primary key default true check(id),seen_at timestamptz not null, data jsonb not null default '{}');
alter table public.heartbeat enable row level security;
create policy health_team on public.heartbeat for select to authenticated using(private.access_level() is not null);
create table public.website_public(id boolean primary key default true check(id),content jsonb not null,published_at timestamptz default now());
alter table public.website_public enable row level security;
create policy site_read on public.website_public for select to anon,authenticated using(true);
create function public.publish_website(p_id uuid) returns void language plpgsql security definer set search_path='' as $$ declare v jsonb;begin
 if private.access_level() not in ('owner','admin') or private.access_level() is null then raise exception 'Nicht autorisiert';end if;
 select data into strict v from public.records where id=p_id and kind='website_draft';
 if length(trim(coalesce(v->>'imprint','')))<30 or length(trim(coalesce(v->>'privacy','')))<30 or coalesce((v->>'legal_confirmed')::boolean,false)=false then raise exception 'Rechtliche Angaben fehlen oder wurden nicht geprüft';end if;
 insert into public.website_public(id,content) values(true,v) on conflict(id) do update set content=excluded.content,published_at=now();
 insert into public.audit_log(actor,operation,resource) values(auth.uid(),'PUBLISH_WEBSITE',p_id::text);end $$;
revoke all on function public.publish_website(uuid) from public;
grant execute on function public.publish_website(uuid) to authenticated;
create table public.public_reviews(id uuid primary key, service text not null, stars integer not null check(stars between 1 and 5),feedback text not null,display_name text not null default 'Anonym',created_at timestamptz default now());
alter table public.public_reviews enable row level security;
create policy reviews_read on public.public_reviews for select to anon,authenticated using(true);
-- Only the bot/service role may copy consented, moderated reviews into public_reviews.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('private','private',false,10485760,array['image/png','image/jpeg','image/webp','image/svg+xml','text/html','application/json']);
create policy private_media on storage.objects for all to authenticated using(bucket_id='private' and private.access_level() in ('owner','admin')) with check(bucket_id='private' and private.access_level() in ('owner','admin'));
grant select on public.website_public,public.public_reviews to anon,authenticated;
grant select on public.installation,public.tickets,public.ticket_messages,public.transcripts,public.votes,public.application_sessions,public.heartbeat,public.audit_log,public.actions to authenticated;
grant select,insert,update,delete on public.records,public.staff to authenticated;
grant all on all tables in schema public to service_role;
grant usage,select on all sequences in schema public to service_role;
revoke all on function private.audit_record() from public;
create unique index singleton_config on public.records(kind) where kind in ('welcome','goodbye','security','statistics','settings');
-- Strip unpublished portfolio entries before anything crosses the public boundary.
create or replace function public.publish_website(p_id uuid) returns void language plpgsql security definer set search_path='' as $$ declare v jsonb;begin
 if private.access_level() not in ('owner','admin') or private.access_level() is null then raise exception 'Nicht autorisiert';end if;
 select data into strict v from public.records where id=p_id and kind='website_draft';
 if length(trim(coalesce(v->>'imprint','')))<30 or length(trim(coalesce(v->>'privacy','')))<30 or coalesce((v->>'legal_confirmed')::boolean,false)=false then raise exception 'Rechtliche Angaben fehlen oder wurden nicht geprüft';end if;
 v=jsonb_set(v,'{portfolio}',coalesce((select jsonb_agg(p) from jsonb_array_elements(coalesce(v->'portfolio','[]'::jsonb)) p where p->>'consent'='true' and p->>'published'='true'),'[]'::jsonb));
 insert into public.website_public(id,content) values(true,v) on conflict(id) do update set content=excluded.content,published_at=now();
 insert into public.audit_log(actor,operation,resource) values(auth.uid(),'PUBLISH_WEBSITE',p_id::text);end $$;
create unique index one_review_per_order on public.records((data->>'order_id')) where kind='reviews';
create function private.review_guard() returns trigger language plpgsql security definer set search_path='' as $$
declare o jsonb;c jsonb;begin
 if new.kind<>'reviews' then return new;end if;
 if auth.uid() is not null then
  if TG_OP='INSERT' then raise exception 'Bewertungen können nur Kunden über Discord abgeben';end if;
  if (new.data-'approved') is distinct from (old.data-'approved') then raise exception 'Kundenbewertungen dürfen nur inhaltlich freigegeben werden';end if;
 end if;
 select data into o from public.records where id=(new.data->>'order_id')::uuid and kind='orders';
 if o is null or o->>'status'<>'Abgeschlossen' then raise exception 'Kein abgeschlossener Auftrag';end if;
 select data into c from public.records where id=(o->>'customer_id')::uuid and kind='customers';
 if c is null or c->>'discord_id' is distinct from new.data->>'discord_id' then raise exception 'Bewertung gehört nicht zum Kunden';end if;
 if (new.data->>'stars')::integer not between 1 and 5 then raise exception '1–5 Sterne erforderlich';end if;
 return new;end $$;
create trigger review_guard before insert or update on public.records for each row execute function private.review_guard();
revoke all on function private.review_guard() from public;
create function private.sync_public_review() returns trigger language plpgsql security definer set search_path='' as $$ begin
 if TG_OP='DELETE' then if old.kind='reviews' then delete from public.public_reviews where id=old.id;end if;return old;end if;
 if new.kind='reviews' then
  if new.data->>'approved'='true' and new.data->>'consent'='true' then
   insert into public.public_reviews(id,service,stars,feedback,display_name) values(new.id,coalesce(new.data->>'service',''),(new.data->>'stars')::integer,coalesce(new.data->>'feedback',''),'Anonym')
   on conflict(id) do update set service=excluded.service,stars=excluded.stars,feedback=excluded.feedback;
  else delete from public.public_reviews where id=new.id;end if;
 end if;return new;end $$;
create trigger sync_public_review after insert or update or delete on public.records for each row execute function private.sync_public_review();
revoke all on function private.sync_public_review() from public;
create function private.immutable_kind() returns trigger language plpgsql set search_path='' as $$ begin
 if new.kind is distinct from old.kind then raise exception 'Datensatztyp ist unveränderlich';end if;return new;end $$;
create trigger immutable_kind before update on public.records for each row execute function private.immutable_kind();
revoke all on function private.immutable_kind() from public;
-- Only explicitly public brand artwork, never transcripts or customer screenshots.
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types) values ('brand-assets','brand-assets',true,5242880,array['image/png','image/jpeg','image/webp']);
create policy brand_assets_write on storage.objects for all to authenticated using(bucket_id='brand-assets' and private.access_level() in ('owner','admin','editor')) with check(bucket_id='brand-assets' and private.access_level() in ('owner','admin','editor'));
