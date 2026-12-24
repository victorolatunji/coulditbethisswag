-- Shoppers only from countries we can pay (HEIS, 24 Dec 2026).
-- Clients can be anywhere.
--
-- This table is the only list. The application form reads it and the
-- database checks it. To open a country:
--   insert into public.shopper_countries values ('NZ');
-- To close one, delete its row. Shoppers who are already in stay.
-- AU and SG: confirm with Stripe before launch.

create table public.shopper_countries (
  code text primary key check (code ~ '^[A-Z]{2}$' and code <> 'GB') -- the app writes UK, not GB
);
insert into public.shopper_countries (code) values
  ('CA'), ('US'), ('UK'), ('CH'), ('NO'), ('LI'), ('AU'), ('SG'),
  ('AT'), ('BE'), ('BG'), ('HR'), ('CY'), ('CZ'), ('DK'), ('EE'), ('FI'),
  ('FR'), ('DE'), ('GR'), ('HU'), ('IE'), ('IT'), ('LV'), ('LT'), ('LU'),
  ('MT'), ('NL'), ('PL'), ('PT'), ('RO'), ('SK'), ('SI'), ('ES'), ('SE');

alter table public.shopper_countries enable row level security;
revoke all on public.shopper_countries from public, anon, authenticated;
grant select on public.shopper_countries to anon, authenticated;
create policy "shopper countries: everyone reads" on public.shopper_countries
  for select to anon, authenticated using (true);

-- Stops a city without a country, or in a country we can't pay. It covers
-- applying, Approve, Make shopper, and a shopper changing their city later.
-- An old city that stays the same is left alone.
create function public.check_shopper_country()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := substring(new.city from '^[^,]+, ([A-Z]{2})$');
begin
  if tg_op = 'UPDATE' and new.city is not distinct from old.city then
    return new;
  end if;
  if v_code is null then
    raise exception 'Add the city and country, like Toronto, CA.';
  end if;
  if not exists (select 1 from public.shopper_countries where code = case v_code when 'GB' then 'UK' else v_code end) then
    raise exception 'Shoppers aren''t open in that country yet.';
  end if;
  return new;
end;
$$;
revoke execute on function public.check_shopper_country() from public, anon, authenticated;

create trigger applications_country before insert on public.shopper_applications
  for each row execute function public.check_shopper_country();
create trigger shoppers_country before insert or update of city on public.shoppers
  for each row execute function public.check_shopper_country();
