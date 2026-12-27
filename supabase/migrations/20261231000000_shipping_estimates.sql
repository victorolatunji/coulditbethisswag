-- HEIS, 27 Dec 2026: the shipping price in a quote is an estimate from the
-- parcel's size, the route and the speed. The shopper can change it to what
-- shipping really costs. The client picks Standard or Express on the request.

-- ------------------------------------------------------------------
-- The speed, on the request. It can't change once shoppers have seen it.
-- ------------------------------------------------------------------
alter table public.requests
  add column speed text not null default 'standard' check (speed in ('standard', 'express'));

create function public.keep_speed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if not public.is_trusted() and old.status::text <> 'review' then
    raise exception 'The shipping speed can''t change now.';
  end if;
  return new;
end;
$$;
create trigger requests_speed before update of speed on public.requests
  for each row when (new.speed is distinct from old.speed) execute function public.keep_speed();

-- the same as before, with the speed
create or replace function public.send_request(p_request jsonb, p_ask boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  r public.requests := jsonb_populate_record(null::public.requests, p_request);
  v jsonb;
  v_out public.requests;
begin
  if v_me is null then
    raise exception 'Sign in first.';
  end if;
  v := public.check_words(r.title, r.brand, r.notes, r.links, r.kind, r.world, r.product_id);
  if v ->> 'result' = 'stop' and not coalesce(p_ask, false) then
    insert into public.stopped_requests (client_id, title, words)
    values (v_me, left(coalesce(r.title, ''), 200), array(select jsonb_array_elements_text(v -> 'words')));
    perform public.keep_wording(v_me, null, r.title, r.brand, r.notes, r.links, r.kind, array(select jsonb_array_elements_text(v -> 'words')));
    return jsonb_build_object('stopped', true);
  end if;
  perform set_config('app.ask_team', case when v ->> 'result' = 'stop' then '1' else '' end, true);
  insert into public.requests (client_id, title, world, kind, fit, need_by, speed, brand, size, condition, budget, currency, links, notes, ship_to, shopper_id, product_id)
  values (v_me, r.title, r.world, r.kind, r.fit, r.need_by, coalesce(r.speed, 'standard'), r.brand, r.size, coalesce(r.condition, 'any'), r.budget, coalesce(r.currency, 'CAD'),
    coalesce(r.links, '{}'), r.notes, r.ship_to, r.shopper_id, r.product_id)
  returning * into v_out;
  perform set_config('app.ask_team', '', true);
  return jsonb_build_object('id', v_out.id, 'status', v_out.status);
end;
$$;

-- ------------------------------------------------------------------
-- Estimates in CA$ for each speed: low tracked prices, with tax where it's
-- known. A Standard price our team already changed stays.
-- ------------------------------------------------------------------
alter table public.ship_prices add column speed text not null default 'standard' check (speed in ('standard', 'express'));
alter table public.ship_prices drop constraint ship_prices_pkey, add primary key (parcel, area, speed);

update public.ship_prices s set price = v.price
from (values
  ('small', 'home', 20), ('shoebox', 'home', 25), ('large', 'home', 30),
  ('small', 'us_ca', 20), ('shoebox', 'us_ca', 28), ('large', 'us_ca', 42),
  ('small', 'world', 35), ('shoebox', 'world', 60), ('large', 'world', 100)
) as v(parcel, area, price)
where s.parcel = v.parcel and s.area = v.area and s.estimate;

insert into public.ship_prices (parcel, area, speed, price) values
  ('small', 'home', 'express', 25), ('shoebox', 'home', 'express', 35), ('large', 'home', 'express', 45),
  ('small', 'us_ca', 'express', 35), ('shoebox', 'us_ca', 'express', 55), ('large', 'us_ca', 'express', 75),
  ('small', 'world', 'express', 65), ('shoebox', 'world', 'express', 100), ('large', 'world', 'express', 165);

-- the smallest parcel a piece fits in, from what the client asked for
create function public.min_parcel(p_kind text, p_title text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case
    when p_title ~* '\m(wallet|card ?holder|coin purse|key ?chain|key ?ring|shoe ?lace|dust ?bag|bag charm|luggage tag)s?\M' then 'small'
    when coalesce(p_kind, 'clothing') = 'clothing' and p_title ~* '\m((over|trench|pea|rain|top)?coat|parka|puffer)s?\M' then 'large'
    when coalesce(p_kind, 'bag') = 'bag' and p_title ~* '\m(suitcase|luggage)s?\M' then 'large'
    when p_kind in ('shoes', 'bag') then 'shoebox'
    when p_kind is null and p_title ~* '\m(shoe|sneaker|trainer|boot|loafer|heel|backpack|handbag|tote)s?\M' then 'shoebox'
    else 'small'
  end;
$$;

-- Each parcel size with its estimate for this shopper and this request, and
-- whether the piece fits. Nothing when the shopper's own country isn't known;
-- the longest route when the client's isn't.
create function public.quote_shipping(p_request uuid)
returns table (parcel text, price numeric, fits boolean)
language sql
stable
set search_path = ''
as $$
  with place as (
    select substring(s.city from ',\s*([A-Z]{2})$') as a, substring(r.ship_to from ',\s*([A-Z]{2})$') as b, r.speed,
      public.min_parcel(coalesce(r.kind, case when r.world in ('sneakers', 'footwear') then 'shoes' end), r.title) as least
    from public.requests r, public.shoppers s
    where r.id = p_request and s.id = (select auth.uid())
  ), sizes(id, n) as (values ('small', 1), ('shoebox', 2), ('large', 3))
  select z.id, p.price, z.n >= (select n from sizes where id = place.least)
  from place cross join sizes z
  join public.ship_prices p on p.parcel = z.id and p.speed = place.speed and p.area = case
    when place.a = place.b then 'home'
    when place.a in ('CA', 'US') and place.b in ('CA', 'US') then 'us_ca'
    else 'world' end
  where place.a is not null
  order by z.n;
$$;
revoke all on function public.quote_shipping(uuid) from public, anon;
grant execute on function public.quote_shipping(uuid) to authenticated;

-- are real payments open? Shoppers can't read the settings themselves
create function public.payments_required()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select coalesce((select required from public.payment_settings), false);
$$;
revoke all on function public.payments_required() from public, anon;
grant execute on function public.payments_required() to authenticated;

-- ------------------------------------------------------------------
-- On the quote: what we estimated when it was sent
-- ------------------------------------------------------------------
alter table public.quotes
  add column ship_estimate numeric(12,2);

-- The shopper sets the price; the estimate next to it is always ours. A quote
-- that's still open keeps its estimate until its size changes. Quotes without
-- a size (sent where payments aren't on yet) stop once payments are required.
create function public.check_quote_shipping()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v record;
begin
  if public.is_trusted() then
    return new;
  end if;
  if new.status::text <> 'pending' then
    new.ship_estimate := old.ship_estimate; -- (only an update can get here)
    return new;
  end if;
  if new.parcel is null then
    if (tg_op = 'UPDATE' and old.parcel is not null) or public.payments_required() then
      raise exception 'Pick the parcel''s size.';
    end if;
    new.ship_estimate := null;
    return new;
  end if;
  if new.currency <> 'CAD' then
    raise exception 'Quote in Canadian dollars.';
  end if;
  if tg_op = 'UPDATE' and old.status::text = 'pending' and old.expires_at > now() and old.parcel = new.parcel and old.ship_estimate is not null then
    new.ship_estimate := old.ship_estimate;
  else
    select * into v from public.quote_shipping(new.request_id) q where q.parcel = new.parcel;
    if v.price is null then
      raise exception 'Add your city and country in your profile first.';
    end if;
    if not v.fits then
      raise exception 'That parcel is too small for this piece. Pick a bigger one.';
    end if;
    new.ship_estimate := v.price;
  end if;
  return new;
end;
$$;
create trigger quotes_shipping before insert or update on public.quotes
  for each row execute function public.check_quote_shipping();

-- ------------------------------------------------------------------
-- We buy the label and the shopper quoted below our estimate: what's missing,
-- up to the estimate, comes off their fee. Above the estimate it's on us.
-- (Without the trigger buyers_low_shipping, all of it is on us again.)
-- ------------------------------------------------------------------
create function public.low_shipping()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  select greatest(least(new.label, q.ship_estimate) - q.shipping, 0) into new.ship_extra
    from public.deals d join public.quotes q on q.id = d.quote_id
    where d.id = new.deal_id and q.ship_estimate is not null;
  new.ship_extra := coalesce(new.ship_extra, old.ship_extra);
  return new;
end;
$$;
create trigger buyers_low_shipping before update of label on public.deal_buyers
  for each row when (old.label is null and new.label is not null and new.buyer = 'company') execute function public.low_shipping();
