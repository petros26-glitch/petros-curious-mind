update storage.buckets
set public = false
where id = 'story-images'
  and public = true
  and not exists (
    select 1
    from storage.objects
    where bucket_id = 'story-images'
  );
