-- A saved piece leaves the client's wishlist once their deal for it
-- finishes: they own it now. While it's only requested it stays saved
-- (the app tags it Requested), so a cancelled deal loses nothing.
create or replace function public.wishlist_drop_finished()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'completed' and old.status is distinct from 'completed' then
    delete from public.wishlist wl
    using public.requests r
    where r.id = new.request_id
      and r.product_id is not null
      and wl.user_id = new.client_id
      and wl.item_id = r.product_id;
  end if;
  return new;
end;
$$;

drop trigger if exists wishlist_drop_finished on public.deals;
create trigger wishlist_drop_finished
  after update of status on public.deals
  for each row execute function public.wishlist_drop_finished();
