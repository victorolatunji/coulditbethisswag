-- Fixes from the bug check. The old version of the app keeps working with this.

-- No name given at sign-up: none is saved. Before, it was the part of their
-- email before the @, and shoppers and public reviews showed it.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (new.id, left(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), 60));
  return new;
end;
$$;

-- the ones already saved that way, where they never typed a name themselves
update public.profiles p set display_name = null
from auth.users u
where u.id = p.id
  and p.display_name = left(split_part(u.email, '@', 1), 60)
  and nullif(btrim(u.raw_user_meta_data ->> 'name'), '') is null;

-- same as before, but a name that's the start of their email stays private
create or replace function public.shopper_reviews(p_shopper uuid, p_limit integer default 3)
returns table (deal_id uuid, stars smallint, note text, rated_at timestamptz, reviewer text, mine boolean, total integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case when public.is_admin() then r.deal_id end,
    r.stars,
    public.clean_note(r.note),
    r.created_at,
    case when lower(btrim(p.display_name)) = lower(split_part(u.email, '@', 1)) then 'A client'
      else coalesce(nullif(split_part(btrim(p.display_name), ' ', 1), ''), 'A client') end,
    r.client_id = auth.uid(),
    (count(*) over ())::integer
  from public.ratings r
  left join public.profiles p on p.id = r.client_id
  left join auth.users u on u.id = r.client_id
  where r.shopper_id = p_shopper
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 3), 1), 50);
$$;

-- Ratings hold the client's account id, so only the two people on the deal and
-- our team read them directly. Everyone else gets shopper_reviews.
drop policy "ratings: public" on public.ratings;
create policy "ratings: own deals and admin read" on public.ratings
  for select to authenticated
  using (client_id = (select auth.uid()) or shopper_id = (select auth.uid()) or public.is_admin());

-- A province or state saved as the country ("Toronto, ON"): the real country.
-- Only the codes no country uses; "CA" and the like can mean both.
do $$
declare
  v_ca text := '^([^,]+), (ON|QC|BC|AB|MB|NB|NS)$';
  v_us text := '^([^,]+), (NY|NJ|NV|NH|TX|WA|OH|MI|OR|UT|WI|CT|DC|IA|KS|ND|NM|OK|RI|WV|WY|HI|AK)$';
begin
  update public.requests set ship_to = regexp_replace(ship_to, v_ca, '\1, CA') where ship_to ~ v_ca and status in ('open', 'quoted');
  update public.requests set ship_to = regexp_replace(ship_to, v_us, '\1, US') where ship_to ~ v_us and status in ('open', 'quoted');
  update public.profiles set city = regexp_replace(city, v_ca, '\1, CA') where city ~ v_ca;
  update public.profiles set city = regexp_replace(city, v_us, '\1, US') where city ~ v_us;
end;
$$;

-- Live orders and past deals: the last line of each deal, and how many are new
-- to you. Before, the app read the newest 200 lines of all deals together.
-- Runs with the reader's own rights, so only deals they're on answer.
create function public.deal_glances(p_deals uuid[])
returns table (deal_id uuid, last_body text, last_at timestamptz, unread integer, newest text)
language sql
stable
set search_path = ''
as $$
  select d.id, l.body, l.created_at, coalesce(n.unread, 0)::integer, n.newest
  from public.deals d
  left join public.deal_reads r on r.deal_id = d.id and r.user_id = (select auth.uid())
  left join lateral (
    select m.body, m.created_at from public.messages m where m.deal_id = d.id order by m.id desc limit 1
  ) l on true
  left join lateral (
    select count(*) as unread, (array_agg(m.body order by m.id desc))[1] as newest
    from public.messages m
    where m.deal_id = d.id and m.sender_id is distinct from (select auth.uid())
      and m.created_at > coalesce(r.read_at, '-infinity'::timestamptz)
  ) n on true
  where d.id = any (p_deals);
$$;
revoke execute on function public.deal_glances(uuid[]) from public, anon;
grant execute on function public.deal_glances(uuid[]) to authenticated;

-- A shopper's whole card, private parts too (strikes, pauses, to-do list): for
-- themselves, and all of them for our team. Goes with the next migration.
create function public.my_shopper_card()
returns setof public.shoppers
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.shoppers where id = (select auth.uid());
$$;

create function public.admin_shoppers()
returns setof public.shoppers
language sql
stable
security definer
set search_path = ''
as $$
  select * from public.shoppers where (select public.is_admin());
$$;
revoke execute on function public.my_shopper_card(), public.admin_shoppers() from public, anon;
grant execute on function public.my_shopper_card(), public.admin_shoppers() to authenticated;

-- The quote check reads a shopper's strikes pause, which the next migration
-- hides. It asks this instead, so who is trusted stays checked as before.
create function public.quoting_blocked(p_shopper uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.shoppers s where s.id = p_shopper and s.id = (select auth.uid()) and (s.suspended or s.quoting_paused));
$$;

revoke execute on function public.quoting_blocked(uuid) from public, anon;
grant execute on function public.quoting_blocked(uuid) to authenticated;

create or replace function public.check_quote_allowed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'pending' and not public.is_trusted() and public.quoting_blocked(new.shopper_id) then
    raise exception 'Quoting is paused. See your profile.';
  end if;
  return new;
end;
$$;
