-- Additive feature extension; no existing data or policies are removed.
alter table public.actions drop constraint actions_action_check;
alter table public.actions add constraint actions_action_check check(action in ('publish_panel','test_panel','ticket_close','ticket_reopen','ticket_claim','ticket_release','ticket_archive','application_review','setup_reaction_role','poll_close','moderate','backup','restore','publish_announcement','sync_commands'));
create or replace function public.enqueue_action(p_action text,p_payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
 declare v_id uuid;v_role text;begin
 v_role=private.access_level();
 if v_role is null or not (v_role in ('owner','admin') or (v_role='support' and p_action in ('ticket_close','ticket_reopen','ticket_claim','ticket_release')) or (v_role='editor' and p_action in ('publish_panel','test_panel','publish_announcement'))) then raise exception 'Nicht autorisiert';end if;
 if pg_column_size(p_payload)>65536 then raise exception 'Aktion zu groß';end if;
 perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
 if (select count(*) from public.actions where actor=auth.uid() and created_at>now()-interval '1 minute')>=10 then raise exception 'Maximal 10 Aktionen pro Minute';end if;
 insert into public.actions(actor,action,payload) values(auth.uid(),p_action,p_payload) returning id into v_id;return v_id;end $$;
revoke all on function public.enqueue_action(text,jsonb) from public;
grant execute on function public.enqueue_action(text,jsonb) to authenticated;
-- Only the trusted worker can reserve tickets. Per-user lock works across worker processes.
create function public.reserve_ticket(p_user text,p_category uuid) returns public.tickets language plpgsql security invoker set search_path='' as $$
declare cfg jsonb;max_open int;out_row public.tickets;
begin
 if p_user !~ '^[0-9]{15,22}$' then raise exception 'Ungültige Benutzer-ID';end if;
 perform pg_advisory_xact_lock(hashtext('ticket:'||p_user));
 select data into cfg from public.records where id=p_category and kind='ticket_categories';
 if cfg is null or coalesce((cfg->>'enabled')::boolean,true)=false then raise exception 'Kategorie geschlossen';end if;
 max_open:=greatest(1,least(20,coalesce((cfg->>'max_open')::int,1)));
 if (select count(*) from public.tickets where user_id=p_user and status in ('opening','open','claimed'))>=max_open then raise exception 'Maximale offene Ticketanzahl erreicht';end if;
 insert into public.tickets(user_id,category_id,status) values(p_user,p_category,'opening') returning * into out_row;
 return out_row;
end $$;
revoke all on function public.reserve_ticket(text,uuid) from public,anon,authenticated;
grant execute on function public.reserve_ticket(text,uuid) to service_role;
