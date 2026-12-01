-- Add a third story state without exposing unpublished story content.
alter table public.stories
  add column if not exists upcoming boolean not null default false;

create index if not exists stories_upcoming_created_idx
  on public.stories (upcoming, created_at desc)
  where upcoming = true and published = false and deleted_at is null;

-- This view intentionally exposes only teaser fields. The underlying stories
-- table continues to hide drafts and full story content from public readers.
create or replace view public.upcoming_story_teasers
with (security_barrier = true)
as
select id, title, excerpt, image_path, created_at
from public.stories
where upcoming = true
  and published = false
  and deleted_at is null;

revoke all on public.upcoming_story_teasers from public;
grant select on public.upcoming_story_teasers to anon, authenticated;
