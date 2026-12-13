-- Keep published website updates organised without changing their live status.
alter table public.site_updates
  add column if not exists archived_at timestamptz;

-- Only already-published updates may be placed in the archive.
do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conrelid = 'public.site_updates'::regclass
      and conname = 'site_updates_archived_only_when_published'
  ) then
    alter table public.site_updates
      add constraint site_updates_archived_only_when_published
      check (archived_at is null or status = 'published');
  end if;
end
$$;

create index if not exists site_updates_archived_at_idx
  on public.site_updates (archived_at desc)
  where archived_at is not null;
