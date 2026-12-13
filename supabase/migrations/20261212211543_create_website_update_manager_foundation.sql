
create table if not exists public.site_updates (
  id uuid primary key default gen_random_uuid(),
  title text not null check (char_length(title) between 1 and 180),
  summary text not null default '' check (char_length(summary) <= 2000),
  category text not null default 'mixed' check (category in ('content','design','settings','feature','mixed')),
  status text not null default 'draft' check (status in ('draft','ready','publishing','published','failed','recovery_pending','rolled_back','cancelled')),
  base_commit_sha text,
  publish_commit_sha text,
  render_deploy_id text,
  recovery_mode text not null default 'automatic_and_manual' check (recovery_mode in ('automatic_and_manual','automatic_only','manual_only','disabled')),
  idempotency_key text unique,
  created_by uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  published_at timestamptz,
  last_error text
);
create table if not exists public.site_update_files (
  id uuid primary key default gen_random_uuid(),
  update_id uuid not null references public.site_updates(id) on delete cascade,
  path text not null check (char_length(path) between 1 and 240 and path ~ '^[A-Za-z0-9._/-]+$' and path !~ '(^/|(^|/)\.\.?(/|$)|(^|/)\.git(/|$)|(^|/)\.env($|\.)|\\)'),
  operation text not null default 'upsert' check (operation in ('upsert','delete')),
  content text,
  base_blob_sha text,
  content_sha256 text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(update_id,path),
  check ((operation='delete' and content is null) or (operation='upsert' and content is not null and char_length(content)<=300000))
);
create table if not exists public.site_settings (
  setting_key text primary key check (setting_key ~ '^[a-z][a-z0-9_.-]{1,99}$' and setting_key !~ '(secret|password|token|credential|private)'),
  setting_value jsonb not null,
  is_public boolean not null default true,
  updated_by uuid references auth.users(id) on delete set null,
  updated_at timestamptz not null default now(),
  check (pg_column_size(setting_value)<=65536)
);
create table if not exists public.site_update_history (
  id bigint generated always as identity primary key,
  update_id uuid not null references public.site_updates(id) on delete cascade,
  event_type text not null check (event_type in ('created','edited','validated','publish_requested','commit_created','checks_passed','deploy_started','deploy_verified','publish_failed','recovery_started','recovery_completed','recovery_failed','cancelled')),
  status text,
  commit_sha text,
  render_deploy_id text,
  details jsonb not null default '{}'::jsonb,
  actor_id uuid references auth.users(id) on delete set null,
  created_at timestamptz not null default now(),
  check (pg_column_size(details)<=65536)
);
create table if not exists public.site_update_snapshots (
  id bigint generated always as identity primary key,
  update_id uuid not null references public.site_updates(id) on delete cascade,
  snapshot_kind text not null check (snapshot_kind in ('file','setting')),
  target text not null check (char_length(target) between 1 and 240),
  previous_operation text check (previous_operation in ('upsert','delete')),
  previous_content text,
  previous_value jsonb,
  created_at timestamptz not null default now(),
  check ((snapshot_kind='file' and previous_value is null and ((previous_operation='delete' and previous_content is null) or (previous_operation='upsert' and previous_content is not null))) or (snapshot_kind='setting' and previous_operation is null and previous_content is null))
);
create index if not exists site_updates_status_created_idx on public.site_updates(status,created_at desc);
create index if not exists site_update_files_update_idx on public.site_update_files(update_id);
create index if not exists site_update_history_update_idx on public.site_update_history(update_id,created_at desc);
create index if not exists site_update_snapshots_update_idx on public.site_update_snapshots(update_id);
alter table public.site_updates enable row level security;
alter table public.site_update_files enable row level security;
alter table public.site_settings enable row level security;
alter table public.site_update_history enable row level security;
alter table public.site_update_snapshots enable row level security;
revoke all on public.site_updates,public.site_update_files,public.site_update_history,public.site_update_snapshots from anon,authenticated;
revoke all on public.site_settings from anon,authenticated;
grant select,insert,update on public.site_updates to authenticated;
grant select,insert,update,delete on public.site_update_files to authenticated;
grant select,insert,update,delete on public.site_settings to authenticated;
grant select on public.site_update_history,public.site_update_snapshots to authenticated;
grant select on public.site_settings to anon;
grant usage,select on sequence public.site_update_history_id_seq to authenticated;
create policy "Admins manage site updates" on public.site_updates for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins manage site update files" on public.site_update_files for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins read site update history" on public.site_update_history for select to authenticated using ((select private.is_admin()));
create policy "Service role writes site update history" on public.site_update_history for insert to service_role with check (true);
create policy "Admins read site update snapshots" on public.site_update_snapshots for select to authenticated using ((select private.is_admin()));
create policy "Service role manages site update snapshots" on public.site_update_snapshots for all to service_role using (true) with check (true);
