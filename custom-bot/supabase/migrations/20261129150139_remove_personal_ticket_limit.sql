create or replace function public.reserve_ticket(p_user text,p_category uuid)
returns public.tickets language plpgsql security invoker set search_path='' as $$
declare cfg jsonb; out_row public.tickets;
begin
 if p_user !~ '^[0-9]{15,22}$' then raise exception 'Ungültige Benutzer-ID'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtext('ticket:'||p_user));
 select data into cfg from public.records where id=p_category and kind='ticket_categories';
 if cfg is null or coalesce((cfg->>'enabled')::boolean,true)=false then raise exception 'Kategorie geschlossen'; end if;
 insert into public.tickets(user_id,category_id,status) values(p_user,p_category,'opening') returning * into out_row;
 return out_row;
end $$;
revoke all on function public.reserve_ticket(text,uuid) from public,anon,authenticated;
grant execute on function public.reserve_ticket(text,uuid) to service_role;
-- Compatibility with older deployed bot versions; current code ignores this obsolete field.
update public.records set data=jsonb_set(data,'{max_open}','2147483647'::jsonb,true)
where kind='ticket_categories' and data->'max_open' is distinct from '2147483647'::jsonb;