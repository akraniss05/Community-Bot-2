-- Store: stabile Kundennummern, Dashboard-Zugang nur mit Discord-Rolle, Bestellung aus dem Dashboard löschen.

-- Kundennummern (LL-00001 …). Pro Discord-Konto genau eine, vergeben beim ersten Kauf. Lücken sind möglich, Überschneidungen nicht.
create sequence if not exists public.shop_customer_seq start 1;
create table if not exists public.shop_customers(
 user_id text primary key check(user_id ~ '^[0-9]{15,22}$'),
 customer_number text not null unique check(customer_number ~ '^LL-[0-9]{5,}$'),
 created_at timestamptz not null default now()
);
alter table public.shop_customers enable row level security;
create policy shop_customers_read on public.shop_customers for select to authenticated using(private.access_level() in ('owner','admin'));
grant select on public.shop_customers to authenticated;
grant all on public.shop_customers to service_role;
grant usage,select on sequence public.shop_customer_seq to service_role;

create or replace function public.assign_customer_number(p_user text) returns text language plpgsql security definer set search_path='' as $$
declare v text;
begin
 if p_user !~ '^[0-9]{15,22}$' then raise exception 'Ungültige Benutzer-ID'; end if;
 select customer_number into v from public.shop_customers where user_id=p_user;
 if v is not null then return v; end if;
 insert into public.shop_customers(user_id,customer_number) values(p_user,'LL-'||lpad(nextval('public.shop_customer_seq')::text,5,'0'))
 on conflict(user_id) do nothing;
 select customer_number into strict v from public.shop_customers where user_id=p_user;
 return v;
end $$;
revoke all on function public.assign_customer_number(text) from public,anon,authenticated;
grant execute on function public.assign_customer_number(text) to service_role;

-- Mitglieder mit der vom Bot erstellten Dashboard-Rolle (vom Bot synchronisiert).
create table if not exists public.dashboard_members(
 discord_id text primary key check(discord_id ~ '^[0-9]{15,22}$'),
 synced_at timestamptz not null default now()
);
alter table public.dashboard_members enable row level security;
create policy dashboard_members_read on public.dashboard_members for select to authenticated using(private.access_level()='owner');
grant select on public.dashboard_members to authenticated;
grant all on public.dashboard_members to service_role;

-- Zugriff: Owner immer. Alle anderen brauchen die Discord-Rolle; Staff-Eintrag legt nur noch die Stufe fest (Standard admin).
create or replace function private.access_level() returns text language sql stable security definer set search_path='' as $$
 select case
  when exists(select 1 from auth.identities i join public.installation s on i.provider_id=s.owner_discord_id where i.user_id=auth.uid() and i.provider='discord') then 'owner'
  when exists(select 1 from auth.identities i join public.dashboard_members m on m.discord_id=i.provider_id where i.user_id=auth.uid() and i.provider='discord')
   then coalesce((select s.role from public.staff s where s.user_id=auth.uid()),'admin')
  else null end;
$$;
create or replace function public.worker_access(p_user uuid) returns text language sql stable security definer set search_path='' as $$
 select case
  when exists(select 1 from auth.identities i join public.installation s on s.owner_discord_id=i.provider_id where i.user_id=p_user and i.provider='discord') then 'owner'
  when exists(select 1 from auth.identities i join public.dashboard_members m on m.discord_id=i.provider_id where i.user_id=p_user and i.provider='discord')
   then coalesce((select role from public.staff where user_id=p_user),'admin')
  else null end $$;
revoke all on function public.worker_access(uuid) from public,anon,authenticated;
grant execute on function public.worker_access(uuid) to service_role;

alter table public.actions drop constraint actions_action_check;
alter table public.actions add constraint actions_action_check check(action in ('publish_panel','test_panel','ticket_close','ticket_reopen','ticket_claim','ticket_release','ticket_archive','ticket_manage','application_review','setup_reaction_role','poll_close','moderate','backup','restore','publish_announcement','sync_commands',
 'module_publish','module_sync','suggestion_decide','xp_adjust','tempvoice_close','automod_sync','store_update','coupon_create','developer_status',
 'order_delete','dashboard_role_sync'));
