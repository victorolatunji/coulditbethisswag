-- Edit profile: profile photos.
-- A public storage bucket, one folder per person (<user id>/<file>).
-- Anyone can see a photo (they show on shopper cards and in chats); only
-- you can add, replace or remove the photos in your own folder.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('avatars', 'avatars', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;

create policy "avatars: add own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: change own" on storage.objects
  for update to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "avatars: remove own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'avatars' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- the shopper card's photo follows the profile photo, so it's set in one place
create or replace function public.sync_shopper_photo()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.avatar_url is distinct from old.avatar_url then
    update public.shoppers set photo_url = new.avatar_url where id = new.id;
  end if;
  return new;
end;
$$;

create trigger profiles_photo_to_shopper after update of avatar_url on public.profiles
  for each row execute function public.sync_shopper_photo();
