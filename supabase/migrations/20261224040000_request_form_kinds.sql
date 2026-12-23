-- The request form, tidier: what a piece is (so it asks for the right size),
-- men's or women's, when it's needed, a city on every new request, and the
-- UK written as "UK".

-- What an item or request is. Empty on an item means "guess it from the
-- name and world"; admin can set it by hand.
alter table public.items
  add column if not exists kind text check (kind in ('shoes', 'clothing', 'bag', 'watch', 'jewellery', 'other'));
alter table public.requests
  add column if not exists kind text check (kind in ('shoes', 'clothing', 'bag', 'watch', 'jewellery', 'other'));

-- Men's or Women's (shoes and clothing), and when it's needed (empty = no rush)
alter table public.requests
  add column if not exists fit text check (fit in ('mens', 'womens', 'unisex', 'kids')),
  add column if not exists need_by date;

-- Every new request says where it's going ("City, CC"), so shoppers can
-- price shipping. Older requests without one are left as they are.
create or replace function public.request_needs_city()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.ship_to is null or btrim(new.ship_to) = '' then
    raise exception 'Add where it''s going.';
  end if;
  return new;
end;
$$;

drop trigger if exists request_needs_city on public.requests;
create trigger request_needs_city
  before insert on public.requests
  for each row execute function public.request_needs_city();

-- "London, GB" becomes "London, UK" everywhere it's saved
update public.profiles set city = regexp_replace(city, ',\s*GB$', ', UK') where city ~ ',\s*GB$';
update public.shoppers set city = regexp_replace(city, ',\s*GB$', ', UK') where city ~ ',\s*GB$';
update public.requests set ship_to = regexp_replace(ship_to, ',\s*GB$', ', UK') where ship_to ~ ',\s*GB$';
