-- Durable application progress and extra ticket metadata.
alter table public.actions drop constraint actions_action_check;
alter table public.actions add constraint actions_action_check check(action in ('publish_panel','test_panel','ticket_close','ticket_reopen','ticket_claim','ticket_release','ticket_archive','ticket_manage','application_review','setup_reaction_role','poll_close','moderate','backup','restore','publish_announcement','sync_commands'));
alter table public.tickets add column metadata jsonb not null default '{}'::jsonb check(jsonb_typeof(metadata)='object');
alter table public.tickets add column claimed_at timestamptz;
alter table public.application_sessions add column cursor integer check(cursor>=0);
alter table public.application_sessions add column questions_snapshot jsonb check(questions_snapshot is null or jsonb_typeof(questions_snapshot)='array');
