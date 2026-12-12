
create table if not exists public.site_update_settings (
  id uuid primary key default gen_random_uuid(),
  update_id uuid not null references public.site_updates(id) on delete cascade,
  setting_key text not null check (setting_key ~ '^[a-z][a-z0-9_.-]{1,99}$' and setting_key !~ '(secret|password|token|credential|private)'),
  setting_value jsonb not null,
  is_public boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique(update_id,setting_key),
  check (pg_column_size(setting_value)<=65536)
);
create index if not exists site_update_settings_update_idx on public.site_update_settings(update_id);
alter table public.site_update_settings enable row level security;
revoke all on public.site_update_settings from anon,authenticated;
grant select,insert,update,delete on public.site_update_settings to authenticated;
create policy "Admins manage drafted site settings" on public.site_update_settings for all to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
