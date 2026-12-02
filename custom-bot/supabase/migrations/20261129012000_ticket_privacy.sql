-- Limit support access to explicitly approved ticket categories. Existing owners/admins retain access.
drop policy tickets_team on public.tickets;
create policy tickets_team on public.tickets for select to authenticated using(
 private.access_level() in ('owner','admin') or (private.access_level()='support' and exists(
 select 1 from public.records r where r.id=tickets.category_id and r.kind='ticket_categories' and coalesce(r.data->'dashboard_support_ids','[]'::jsonb) ? auth.uid()::text
 )));
drop policy messages_team on public.ticket_messages;
create policy messages_team on public.ticket_messages for select to authenticated using(exists(select 1 from public.tickets t where t.id=ticket_messages.ticket_id));
drop policy transcripts_team on public.transcripts;
create policy transcripts_team on public.transcripts for select to authenticated using(private.access_level() in ('owner','admin'));
drop policy records_read on public.records;
create policy records_read on public.records for select to authenticated using(
 private.access_level() in ('owner','admin') or
 (private.access_level()='support' and (kind in ('customers','orders','reviews','applications','forms') or (kind='ticket_categories' and coalesce(data->'dashboard_support_ids','[]'::jsonb) ? auth.uid()::text))) or
 (private.access_level()='editor' and kind in ('website_draft','panels','templates','announcements','news','media'))
);
create or replace function public.enqueue_action(p_action text,p_payload jsonb) returns uuid language plpgsql security definer set search_path='' as $$
 declare v_id uuid;v_role text;begin
 v_role=private.access_level();
 if v_role is null or not (v_role in ('owner','admin') or (v_role='support' and p_action in ('ticket_close','ticket_reopen','ticket_claim','ticket_release')) or (v_role='editor' and p_action in ('publish_panel','test_panel','publish_announcement'))) then raise exception 'Nicht autorisiert';end if;
 if v_role='support' and p_action like 'ticket_%' and not exists (
 select 1 from public.tickets t join public.records r on r.id=t.category_id
 where t.id::text=p_payload->>'ticket_id' and r.kind='ticket_categories' and coalesce(r.data->'dashboard_support_ids','[]'::jsonb) ? auth.uid()::text
 ) then raise exception 'Kein Zugriff auf Ticketkategorie';end if;
 if pg_column_size(p_payload)>65536 then raise exception 'Aktion zu groß';end if;
 perform pg_advisory_xact_lock(hashtext(auth.uid()::text));
 if (select count(*) from public.actions where actor=auth.uid() and created_at>now()-interval '1 minute')>=10 then raise exception 'Maximal 10 Aktionen pro Minute';end if;
 insert into public.actions(actor,action,payload) values(auth.uid(),p_action,p_payload) returning id into v_id;return v_id;end $$;
revoke all on function public.enqueue_action(text,jsonb) from public;
grant execute on function public.enqueue_action(text,jsonb) to authenticated;
