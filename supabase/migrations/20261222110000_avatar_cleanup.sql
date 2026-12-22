-- Changing your profile photo deletes the old one. Storage only lets you
-- delete files you're allowed to look up, so you can now list your own folder.
create policy "avatars: see own" on storage.objects
  for select to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);
