-- Add the Upcoming state to stories. Teaser-only public access is created
-- separately by the secure_upcoming_story_teasers migration.
alter table public.stories
  add column if not exists upcoming boolean not null default false;

create index if not exists stories_upcoming_created_idx
  on public.stories (upcoming, created_at desc)
  where upcoming = true and published = false and deleted_at is null;
