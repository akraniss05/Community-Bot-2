-- LiveryLab Modul-Center (additiv). Keine bestehenden Daten werden verändert.
-- Neue Datensatztypen für Moduleinstellungen, Banner Studio, eigene Emojis und Community-Inhalte.
alter table public.records drop constraint records_kind_check;
alter table public.records add constraint records_kind_check check(kind in ('welcome','goodbye','ticket_categories','panels','forms','announcements','news','polls','statistics','customers','orders','reviews','roles','moderation','security','logs','settings','modules','website_draft','backups','media','applications','templates',
 'module_settings','banners','emoji_assets','custom_commands','faq','auto_replies'));
-- Pro Modul genau ein Einstellungsdatensatz (name = Modulschlüssel).
create unique index if not exists module_settings_unique on public.records(name) where kind='module_settings';

-- Editoren dürfen Banner und eigene Emojis gestalten (zusätzliche, permissive Policies).
create policy records_design_read on public.records for select to authenticated using(private.access_level()='editor' and kind in ('banners','emoji_assets'));
create policy records_design_write on public.records for all to authenticated using(private.access_level()='editor' and kind in ('banners','emoji_assets')) with check(private.access_level()='editor' and kind in ('banners','emoji_assets'));

-- Neue Bot-Aktionen aus dem Dashboard (Owner/Admin; Worker prüft erneut).
alter table public.actions drop constraint actions_action_check;
alter table public.actions add constraint actions_action_check check(action in ('publish_panel','test_panel','ticket_close','ticket_reopen','ticket_claim','ticket_release','ticket_archive','ticket_manage','application_review','setup_reaction_role','poll_close','moderate','backup','restore','publish_announcement','sync_commands',
 'module_publish','module_sync','suggestion_decide','xp_adjust','tempvoice_close','automod_sync','store_update','coupon_create','developer_status'));

-- Level & XP. Nur der Bot (service_role) schreibt.
create table if not exists public.member_xp(
 user_id text primary key check(user_id ~ '^[0-9]{15,22}$'),
 xp bigint not null default 0 check(xp>=0),
 level integer not null default 0 check(level>=0),
 messages integer not null default 0 check(messages>=0),
 voice_minutes integer not null default 0 check(voice_minutes>=0),
 display_name text check(length(display_name)<=100),
 last_message_at timestamptz,
 updated_at timestamptz not null default now()
);
create index if not exists member_xp_rank on public.member_xp(xp desc);
alter table public.member_xp enable row level security;
create policy member_xp_read on public.member_xp for select to authenticated using(private.access_level() in ('owner','admin'));

-- TempVoice: von Join-to-Create erzeugte Sprachkanäle.
create table if not exists public.temp_voice_channels(
 channel_id text primary key check(channel_id ~ '^[0-9]{15,22}$'),
 owner_id text not null check(owner_id ~ '^[0-9]{15,22}$'),
 name text not null check(length(name) between 1 and 100),
 locked boolean not null default false,
 hidden boolean not null default false,
 user_limit integer not null default 0 check(user_limit between 0 and 99),
 created_at timestamptz not null default now()
);
alter table public.temp_voice_channels enable row level security;
create policy temp_voice_read on public.temp_voice_channels for select to authenticated using(private.access_level() in ('owner','admin'));

-- Vorschläge mit Abstimmung und Teamentscheidung.
create table if not exists public.suggestions(
 id bigint generated always as identity primary key,
 user_id text not null check(user_id ~ '^[0-9]{15,22}$'),
 title text not null check(length(title) between 1 and 100),
 content text not null check(length(content) between 1 and 1500),
 status text not null default 'open' check(status in ('open','review','accepted','rejected','implemented')),
 channel_id text, message_id text,
 decision_reason text check(length(decision_reason)<=500),
 decided_by text,
 decided_at timestamptz,
 created_at timestamptz not null default now()
);
create index if not exists suggestions_status on public.suggestions(status,created_at desc);
alter table public.suggestions enable row level security;
create policy suggestions_read on public.suggestions for select to authenticated using(private.access_level() in ('owner','admin','support'));
create table if not exists public.suggestion_votes(
 suggestion_id bigint not null references public.suggestions(id) on delete cascade,
 user_id text not null check(user_id ~ '^[0-9]{15,22}$'),
 vote smallint not null check(vote in (-1,1)),
 created_at timestamptz not null default now(),
 primary key(suggestion_id,user_id)
);
alter table public.suggestion_votes enable row level security;
create policy suggestion_votes_read on public.suggestion_votes for select to authenticated using(private.access_level() in ('owner','admin'));

-- Moderationsfälle (Verwarnungen, Timeouts, Kicks, Banns, Bereinigung).
create table if not exists public.mod_cases(
 id bigint generated always as identity primary key,
 user_id text not null check(user_id ~ '^[0-9]{15,22}$'),
 moderator_id text not null check(moderator_id ~ '^[0-9]{15,22}$'),
 action text not null check(action in ('warn','timeout','kick','ban','unban','purge','automod')),
 reason text not null default '' check(length(reason)<=512),
 duration_minutes integer,
 active boolean not null default true,
 created_at timestamptz not null default now()
);
create index if not exists mod_cases_user on public.mod_cases(user_id,created_at desc);
alter table public.mod_cases enable row level security;
create policy mod_cases_read on public.mod_cases for select to authenticated using(private.access_level() in ('owner','admin'));

-- Banner Studio speichert gerenderte PNG/WebP öffentlich; Emoji-Import erlaubt zusätzlich animierte GIFs.
update storage.buckets set allowed_mime_types=array['image/png','image/jpeg','image/webp','image/gif'] where id='brand-assets';

grant select on public.member_xp,public.temp_voice_channels,public.suggestions,public.suggestion_votes,public.mod_cases to authenticated;
grant all on public.member_xp,public.temp_voice_channels,public.suggestions,public.suggestion_votes,public.mod_cases to service_role;
grant usage,select on all sequences in schema public to service_role;
