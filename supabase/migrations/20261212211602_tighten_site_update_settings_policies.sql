
drop policy if exists "Admins manage site settings" on public.site_settings;
drop policy if exists "Visitors read public site settings" on public.site_settings;
create policy "Read permitted site settings" on public.site_settings for select to anon,authenticated using (is_public=true or (select private.is_admin()));
create policy "Admins insert site settings" on public.site_settings for insert to authenticated with check ((select private.is_admin()));
create policy "Admins update site settings" on public.site_settings for update to authenticated using ((select private.is_admin())) with check ((select private.is_admin()));
create policy "Admins delete site settings" on public.site_settings for delete to authenticated using ((select private.is_admin()));
create index if not exists site_updates_created_by_idx on public.site_updates(created_by);
create index if not exists site_update_history_actor_id_idx on public.site_update_history(actor_id);
create index if not exists site_settings_updated_by_idx on public.site_settings(updated_by);
