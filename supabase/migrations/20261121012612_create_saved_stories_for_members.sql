create table if not exists public.saved_stories (
  user_id uuid not null references auth.users(id) on delete cascade,
  story_id uuid not null references public.stories(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, story_id)
);

alter table public.saved_stories enable row level security;

grant select, insert, delete on table public.saved_stories to authenticated;

create policy "Members read their own saved stories"
on public.saved_stories for select to authenticated
using ((select auth.uid()) = user_id);

create policy "Members save published stories as themselves"
on public.saved_stories for insert to authenticated
with check (
  (select auth.uid()) = user_id
  and exists (
    select 1 from public.stories s
    where s.id = story_id and s.published = true
  )
);

create policy "Members remove their own saved stories"
on public.saved_stories for delete to authenticated
using ((select auth.uid()) = user_id);
