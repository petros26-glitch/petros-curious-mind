-- Replace the SECURITY DEFINER teaser view with a dedicated teaser-only table.
-- The public Data API can expose only these fields; full story content remains in stories.

create schema if not exists private;
revoke all on schema private from public, anon, authenticated;

drop view if exists public.upcoming_story_teasers;

create table if not exists public.upcoming_story_teasers (
  id uuid primary key references public.stories(id) on delete cascade,
  title text not null,
  excerpt text not null default '',
  image_path text,
  created_at timestamptz not null
);

alter table public.upcoming_story_teasers enable row level security;

revoke all on public.upcoming_story_teasers from public, anon, authenticated;
grant select on public.upcoming_story_teasers to anon, authenticated;

drop policy if exists "Public can read upcoming story teasers" on public.upcoming_story_teasers;
create policy "Public can read upcoming story teasers"
on public.upcoming_story_teasers
for select
to anon, authenticated
using (true);

create or replace function private.sync_upcoming_story_teaser()
returns trigger
language plpgsql
security definer
set search_path = ''
as $function$
begin
  if tg_op = 'DELETE' then
    delete from public.upcoming_story_teasers where id = old.id;
    return old;
  end if;

  if new.upcoming = true
     and new.published = false
     and new.deleted_at is null then
    insert into public.upcoming_story_teasers (id, title, excerpt, image_path, created_at)
    values (new.id, new.title, coalesce(new.excerpt, ''), new.image_path, new.created_at)
    on conflict (id) do update
      set title = excluded.title,
          excerpt = excluded.excerpt,
          image_path = excluded.image_path,
          created_at = excluded.created_at;
  else
    delete from public.upcoming_story_teasers where id = new.id;
  end if;

  return new;
end;
$function$;

revoke all on function private.sync_upcoming_story_teaser() from public, anon, authenticated;

drop trigger if exists sync_upcoming_story_teaser on public.stories;
create trigger sync_upcoming_story_teaser
after insert or update or delete on public.stories
for each row execute function private.sync_upcoming_story_teaser();

insert into public.upcoming_story_teasers (id, title, excerpt, image_path, created_at)
select id, title, coalesce(excerpt, ''), image_path, created_at
from public.stories
where upcoming = true
  and published = false
  and deleted_at is null
on conflict (id) do update
  set title = excluded.title,
      excerpt = excluded.excerpt,
      image_path = excluded.image_path,
      created_at = excluded.created_at;

delete from public.upcoming_story_teasers t
where not exists (
  select 1 from public.stories s
  where s.id = t.id
    and s.upcoming = true
    and s.published = false
    and s.deleted_at is null
);
