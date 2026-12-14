-- Prevent members from liking or saving stories that are in Recently Deleted.
-- Existing likes/saves are preserved; this only tightens future inserts.

drop policy if exists "Users like published stories as themselves" on public.likes;
create policy "Users like published stories as themselves"
on public.likes
for insert
to authenticated
with check (
  user_id = (select auth.uid())
  and exists (
    select 1
    from public.stories s
    where s.id = likes.story_id
      and s.published = true
      and s.deleted_at is null
  )
);

drop policy if exists "Members save published stories as themselves" on public.saved_stories;
create policy "Members save published stories as themselves"
on public.saved_stories
for insert
to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1
    from public.stories s
    where s.id = saved_stories.story_id
      and s.published = true
      and s.deleted_at is null
  )
);
