-- Fix anonymous comment reads: the previous SELECT policy queried
-- public.user_roles directly, but anon intentionally has no SELECT grant
-- on that table. Use the existing hardened SECURITY DEFINER helper instead.
drop policy if exists "Approved comments and own comments are readable" on public.comments;

create policy "Approved comments and own comments are readable"
on public.comments
for select
to anon, authenticated
using (
  status = 'approved'
  or user_id = (select auth.uid())
  or (select private.is_admin())
);
