-- The site now uses Blogger-hosted cover images exclusively.
-- Remove the unused Supabase Storage policies so this empty legacy bucket cannot be used.
drop policy if exists "Story images are publicly viewable" on storage.objects;
drop policy if exists "Admins upload story images" on storage.objects;
drop policy if exists "Admins update story images" on storage.objects;
drop policy if exists "Admins delete story images" on storage.objects;
