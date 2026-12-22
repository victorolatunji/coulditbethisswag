-- Items: the pieces people can request (HEIS, 22 Dec 2026).
-- - Only admins add, change and remove them.
-- - Draft and hidden items are for admins only. Published ones are public.
-- - Publishing needs a photo, and the tick that we may use the photos.
-- - Pieces to request, not stock: no price, and sizes are the ones made.

create table public.items (
  id uuid primary key default gen_random_uuid(),
  name text not null check (char_length(name) between 2 and 120),
  brand text not null check (char_length(brand) between 1 and 80),
  world text not null check (char_length(world) between 1 and 60),
  status text not null default 'sourceable' check (status in ('sourceable', 'rare', 'resale')),
  description text check (char_length(description) <= 1000),
  sizes text[] not null default '{}' check (coalesce(array_length(sizes, 1), 0) <= 40),
  photos text[] not null default '{}' check (coalesce(array_length(photos, 1), 0) <= 6), -- public links, cover first
  photos_ok boolean not null default false, -- our own photos, or we have permission
  on_home boolean not null default false,
  state text not null default 'draft' check (state in ('draft', 'published', 'hidden')),
  published_at timestamptz, -- first time it went live
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint items_ready_to_publish
    check (state <> 'published' or (coalesce(array_length(photos, 1), 0) >= 1 and photos_ok))
);

create index items_live_idx on public.items (published_at desc) where state = 'published';
create index items_world_idx on public.items (world) where state = 'published';

create trigger items_touch
  before update on public.items
  for each row execute function public.touch_updated_at();

-- remember when an item first went live
create function public.stamp_item_published()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.state = 'published' and new.published_at is null then
    new.published_at := now();
  end if;
  return new;
end;
$$;

create trigger items_published
  before insert or update on public.items
  for each row execute function public.stamp_item_published();

alter table public.items enable row level security;

create policy "items: anyone sees published" on public.items
  for select to anon
  using (state = 'published');
create policy "items: published, or admin" on public.items
  for select to authenticated
  using (state = 'published' or public.is_admin());
create policy "items: admin adds" on public.items
  for insert to authenticated
  with check (public.is_admin());
create policy "items: admin changes" on public.items
  for update to authenticated
  using (public.is_admin())
  with check (public.is_admin());
create policy "items: admin removes" on public.items
  for delete to authenticated
  using (public.is_admin());

grant select on public.items to anon;
grant select, insert, update, delete on public.items to authenticated;

-- ------------------------------------------------------------------
-- Item photos: anyone can view them, only admins add or remove
-- ------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('items', 'items', true, 5242880, array['image/jpeg', 'image/png', 'image/webp'])
on conflict (id) do nothing;

create policy "item photos: admin sees" on storage.objects
  for select to authenticated
  using (bucket_id = 'items' and public.is_admin());
create policy "item photos: admin adds" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'items' and public.is_admin());
create policy "item photos: admin removes" on storage.objects
  for delete to authenticated
  using (bucket_id = 'items' and public.is_admin());
