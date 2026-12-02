-- Owner-Rolle für Partner: Mitglieder mit „Dashboard *“ erhalten im Dashboard und im Bot Owner-Rechte.
alter table public.dashboard_members add column if not exists level text not null default 'admin' check(level in ('admin','owner'));

create or replace function private.access_level() returns text language sql stable security definer set search_path='' as $$
 select case
  when exists(select 1 from auth.identities i join public.installation s on i.provider_id=s.owner_discord_id where i.user_id=auth.uid() and i.provider='discord') then 'owner'
  when exists(select 1 from auth.identities i join public.dashboard_members m on m.discord_id=i.provider_id where i.user_id=auth.uid() and i.provider='discord' and m.level='owner') then 'owner'
  when exists(select 1 from auth.identities i join public.dashboard_members m on m.discord_id=i.provider_id where i.user_id=auth.uid() and i.provider='discord')
   then coalesce((select s.role from public.staff s where s.user_id=auth.uid()),'admin')
  else null end;
$$;
create or replace function public.worker_access(p_user uuid) returns text language sql stable security definer set search_path='' as $$
 select case
  when exists(select 1 from auth.identities i join public.installation s on s.owner_discord_id=i.provider_id where i.user_id=p_user and i.provider='discord') then 'owner'
  when exists(select 1 from auth.identities i join public.dashboard_members m on m.discord_id=i.provider_id where i.user_id=p_user and i.provider='discord' and m.level='owner') then 'owner'
  when exists(select 1 from auth.identities i join public.dashboard_members m on m.discord_id=i.provider_id where i.user_id=p_user and i.provider='discord')
   then coalesce((select role from public.staff where user_id=p_user),'admin')
  else null end $$;
revoke all on function public.worker_access(uuid) from public,anon,authenticated;
grant execute on function public.worker_access(uuid) to service_role;
