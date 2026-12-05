-- CouldItBeThisSWAG: first database setup.
--
-- People:    profiles (everyone), shoppers (vetted personal shoppers)
-- The flow:  requests -> quotes -> deals (one per accepted quote) -> messages (deal chat) -> ratings
-- Extras:    wishlist, saved_searches
--
-- Security: every table has Row Level Security on, so people only reach
-- their own rows. Shoppers see requests sent to them (or open to any
-- shopper). Admins see and manage everything. Important steps (accepting a
-- quote, moving a deal on, closing a deal) only happen through the
-- functions at the bottom, which check the rules.
-- "Grant API access to new tables automatically" is off for this project,
-- so each table's access is granted explicitly here.

-- ------------------------------------------------------------------
-- Types
-- ------------------------------------------------------------------
create type public.user_role as enum ('client', 'shopper', 'admin');
create type public.item_condition as enum ('brand_new', 'like_new', 'used', 'any');
create type public.request_status as enum ('open', 'quoted', 'accepted', 'cancelled', 'closed');
create type public.quote_status as enum ('pending', 'accepted', 'declined', 'withdrawn');
create type public.deal_stage as enum ('accepted', 'sourcing', 'checked', 'shipped', 'delivered');
create type public.deal_status as enum ('active', 'completed', 'cancelled', 'refunded');

-- keeps updated_at current on every edit
create function public.touch_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at := now();
  return new;
end;
$$;

-- ------------------------------------------------------------------
-- profiles: one row per person (made automatically at sign-up)
-- ------------------------------------------------------------------
create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  role public.user_role not null default 'client',
  display_name text check (char_length(display_name) <= 60),
  handle text unique check (handle ~ '^[a-z0-9_]{3,30}$'),
  city text check (char_length(city) <= 80),
  avatar_url text,
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  sizes jsonb not null default '{}'::jsonb,
  worlds text[] not null default '{}',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger profiles_touch before update on public.profiles
  for each row execute function public.touch_updated_at();

-- is the person calling an admin? (security definer so policies can use it
-- without looping back through profiles' own rules)
create function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = (select auth.uid()) and role = 'admin'
  );
$$;

-- trusted = an admin, or the database itself (the SQL editor, the server
-- with the secret key, or one of the deal functions below)
create function public.is_trusted()
returns boolean
language sql
stable
set search_path = ''
as $$
  select current_user not in ('anon', 'authenticated') or public.is_admin();
$$;

-- a profile for every new sign-up
create function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, display_name)
  values (
    new.id,
    left(coalesce(new.raw_user_meta_data ->> 'name', split_part(new.email, '@', 1)), 60)
  );
  return new;
end;
$$;

create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- only admins can change someone's role
create function public.guard_profile()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.role is distinct from old.role and not public.is_trusted() then
    raise exception 'Only an admin can change a role';
  end if;
  return new;
end;
$$;

create trigger profiles_guard before update on public.profiles
  for each row execute function public.guard_profile();

-- ------------------------------------------------------------------
-- shoppers: the public shopper card (admins add shoppers)
-- ------------------------------------------------------------------
create table public.shoppers (
  id uuid primary key references public.profiles (id) on delete cascade,
  handle text not null unique check (handle ~ '^[a-z0-9_]{2,30}$'),
  name text not null check (char_length(name) between 1 and 60),
  city text not null check (char_length(city) <= 80),
  bio text check (char_length(bio) <= 400),
  worlds text[] not null default '{}',
  photo_url text,
  reply_time text check (char_length(reply_time) <= 30),
  shopping_since smallint check (shopping_since between 1990 and 2100),
  vetted boolean not null default false,
  -- kept up to date automatically
  rating_avg numeric(2, 1),
  rating_count integer not null default 0,
  finds integer not null default 0,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger shoppers_touch before update on public.shoppers
  for each row execute function public.touch_updated_at();

-- is the person calling a vetted shopper?
create function public.is_vetted_shopper()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shoppers
    where id = (select auth.uid()) and vetted
  );
$$;

-- shoppers can edit their card, but not their vetting or their numbers
create function public.guard_shopper()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_trusted() then
    return new;
  end if;
  if new.vetted is distinct from old.vetted
    or new.rating_avg is distinct from old.rating_avg
    or new.rating_count is distinct from old.rating_count
    or new.finds is distinct from old.finds
    or new.handle is distinct from old.handle then
    raise exception 'Only an admin can change that';
  end if;
  return new;
end;
$$;

create trigger shoppers_guard before update on public.shoppers
  for each row execute function public.guard_shopper();

-- ------------------------------------------------------------------
-- requests: what a client is looking for
-- ------------------------------------------------------------------
create table public.requests (
  id uuid primary key default gen_random_uuid(),
  client_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  title text not null check (char_length(title) between 2 and 200),
  world text check (char_length(world) <= 60),
  brand text check (char_length(brand) <= 80),
  size text check (char_length(size) <= 40),
  condition public.item_condition not null default 'any',
  budget text check (char_length(budget) <= 40), -- budget band id from the app, in USD
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  links text[] not null default '{}',
  photos text[] not null default '{}',
  notes text check (char_length(notes) <= 1000),
  ship_to text check (char_length(ship_to) <= 120), -- city and country only; full address at checkout
  shopper_id uuid references public.shoppers (id) on delete set null, -- empty = any vetted shopper
  status public.request_status not null default 'open',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index requests_client_idx on public.requests (client_id);
create index requests_shopper_idx on public.requests (shopper_id);
create index requests_status_idx on public.requests (status);

create trigger requests_touch before update on public.requests
  for each row execute function public.touch_updated_at();

-- clients can edit an open request or cancel it; status otherwise moves
-- only through the deal functions
create function public.guard_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_trusted() then
    return new;
  end if;
  if old.status not in ('open', 'quoted') then
    raise exception 'This request can no longer be changed';
  end if;
  if new.status is distinct from old.status and new.status <> 'cancelled' then
    raise exception 'You can only cancel a request';
  end if;
  if new.client_id is distinct from old.client_id then
    raise exception 'Not allowed';
  end if;
  return new;
end;
$$;

create trigger requests_guard before update on public.requests
  for each row execute function public.guard_request();

-- ------------------------------------------------------------------
-- quotes: a shopper's offer on a request
-- ------------------------------------------------------------------
create table public.quotes (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  shopper_id uuid not null default auth.uid() references public.shoppers (id) on delete cascade,
  item_price numeric(12, 2) not null check (item_price >= 0),
  shopper_fee numeric(12, 2) not null check (shopper_fee >= 0),
  shipping numeric(12, 2) not null check (shipping >= 0),
  currency text not null default 'USD' check (currency ~ '^[A-Z]{3}$'),
  note text check (char_length(note) <= 1000),
  status public.quote_status not null default 'pending',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (request_id, shopper_id)
);

create index quotes_request_idx on public.quotes (request_id);
create index quotes_shopper_idx on public.quotes (shopper_id);

create trigger quotes_touch before update on public.quotes
  for each row execute function public.touch_updated_at();

-- shoppers can edit or withdraw a pending quote; accepting happens
-- through accept_quote()
create function public.guard_quote()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_trusted() then
    return new;
  end if;
  if old.status <> 'pending' then
    raise exception 'This quote can no longer be changed';
  end if;
  if new.status not in ('pending', 'withdrawn') then
    raise exception 'Not allowed';
  end if;
  if new.request_id is distinct from old.request_id or new.shopper_id is distinct from old.shopper_id then
    raise exception 'Not allowed';
  end if;
  return new;
end;
$$;

create trigger quotes_guard before update on public.quotes
  for each row execute function public.guard_quote();

-- a new quote marks the request as quoted
create function public.on_quote_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.requests set status = 'quoted'
  where id = new.request_id and status = 'open';
  return new;
end;
$$;

create trigger quotes_created after insert on public.quotes
  for each row execute function public.on_quote_created();

-- ------------------------------------------------------------------
-- deals: one per accepted quote. Its chat lives in messages.
-- ------------------------------------------------------------------
create table public.deals (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null unique references public.requests (id) on delete cascade,
  quote_id uuid not null unique references public.quotes (id) on delete cascade,
  client_id uuid not null references public.profiles (id) on delete cascade,
  shopper_id uuid not null references public.shoppers (id) on delete cascade,
  title text not null, -- the deal summary, used as the chat name
  stage public.deal_stage not null default 'accepted',
  status public.deal_status not null default 'active',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  closed_at timestamptz
);

create index deals_client_idx on public.deals (client_id, status);
create index deals_shopper_idx on public.deals (shopper_id, status);

create trigger deals_touch before update on public.deals
  for each row execute function public.touch_updated_at();

-- a client can have at most 3 open deal chats at once
create function public.check_open_deals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'active' and (
    select count(*) from public.deals
    where client_id = new.client_id and status = 'active' and id <> new.id
  ) >= 3 then
    raise exception 'You already have 3 open deals. Finish one before accepting another quote.';
  end if;
  return new;
end;
$$;

create trigger deals_limit before insert or update of status on public.deals
  for each row execute function public.check_open_deals();

-- is the person calling the client or the shopper on this deal?
create function public.is_deal_member(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.deals
    where id = p_deal
      and (client_id = (select auth.uid()) or shopper_id = (select auth.uid()))
  );
$$;

-- ------------------------------------------------------------------
-- messages: the deal chat
-- ------------------------------------------------------------------
create table public.messages (
  id bigint generated always as identity primary key,
  deal_id uuid not null references public.deals (id) on delete cascade,
  sender_id uuid default auth.uid() references public.profiles (id) on delete set null,
  kind text not null default 'user' check (kind in ('user', 'system')),
  body text not null check (char_length(body) between 1 and 2000),
  photo_url text,
  created_at timestamptz not null default now()
);

create index messages_deal_idx on public.messages (deal_id, created_at);

-- when a deal ends (finished, cancelled or refunded) its chat closes and
-- clears; a deal that completes also counts as a find for the shopper
create function public.on_deal_closed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status <> 'active' then
    delete from public.messages where deal_id = new.id;
    update public.requests set status = 'closed' where id = new.request_id;
    if new.status = 'completed' then
      update public.shoppers set finds = finds + 1 where id = new.shopper_id;
    end if;
  end if;
  return new;
end;
$$;

create trigger deals_closed after update of status on public.deals
  for each row execute function public.on_deal_closed();

-- ------------------------------------------------------------------
-- ratings: one per deal, after delivery
-- ------------------------------------------------------------------
create table public.ratings (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  client_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  shopper_id uuid not null references public.shoppers (id) on delete cascade,
  stars smallint not null check (stars between 1 and 5),
  note text check (char_length(note) <= 500),
  created_at timestamptz not null default now()
);

create index ratings_shopper_idx on public.ratings (shopper_id);

-- keep each shopper's average up to date
create function public.on_rating_changed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_shopper uuid := coalesce(new.shopper_id, old.shopper_id);
begin
  update public.shoppers s set
    rating_avg = (select round(avg(stars)::numeric, 1) from public.ratings where shopper_id = v_shopper),
    rating_count = (select count(*) from public.ratings where shopper_id = v_shopper)
  where s.id = v_shopper;
  return null;
end;
$$;

create trigger ratings_changed after insert or update or delete on public.ratings
  for each row execute function public.on_rating_changed();

-- ------------------------------------------------------------------
-- wishlist and saved searches
-- ------------------------------------------------------------------
create table public.wishlist (
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  item_id text not null check (char_length(item_id) <= 80),
  created_at timestamptz not null default now(),
  primary key (user_id, item_id)
);

create table public.saved_searches (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null default auth.uid() references public.profiles (id) on delete cascade,
  query text not null check (char_length(query) between 1 and 120),
  created_at timestamptz not null default now()
);

create index saved_searches_user_idx on public.saved_searches (user_id);

-- ------------------------------------------------------------------
-- Deal functions: the only way deals start, move on and end
-- ------------------------------------------------------------------

-- the client accepts a quote: a deal and its chat open
create function public.accept_quote(p_quote uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes;
  v_request public.requests;
  v_deal uuid;
begin
  select * into v_quote from public.quotes where id = p_quote for update;
  if not found or v_quote.status <> 'pending' then
    raise exception 'This quote is no longer available';
  end if;

  select * into v_request from public.requests where id = v_quote.request_id for update;
  if v_request.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_request.status not in ('open', 'quoted') then
    raise exception 'This request is no longer open';
  end if;


  insert into public.deals (request_id, quote_id, client_id, shopper_id, title)
  values (v_request.id, v_quote.id, v_request.client_id, v_quote.shopper_id, v_request.title)
  returning id into v_deal;

  update public.quotes set status = 'accepted' where id = v_quote.id;
  update public.quotes set status = 'declined'
    where request_id = v_request.id and id <> v_quote.id and status = 'pending';
  update public.requests set status = 'accepted' where id = v_request.id;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (v_deal, null, 'system', 'Quote accepted. This chat is for this deal only.');

  return v_deal;
end;
$$;

-- the shopper moves the deal on (sourcing, checked, shipped, delivered)
create function public.set_deal_stage(p_deal uuid, p_stage public.deal_stage)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or (v_deal.shopper_id <> (select auth.uid()) and not public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal is closed';
  end if;
  if p_stage <= v_deal.stage then
    raise exception 'A deal can only move forward';
  end if;

  update public.deals set stage = p_stage where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'The deal is now: ' || initcap(p_stage::text) || '.');
end;
$$;

-- the deal ends. The client can confirm a delivered deal as finished;
-- admins can also cancel or refund. Its chat clears (see on_deal_closed).
create function public.close_deal(p_deal uuid, p_outcome public.deal_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal is already closed';
  end if;
  if p_outcome = 'active' then
    raise exception 'Choose how the deal ended';
  end if;
  if not public.is_admin() and not (
    v_deal.client_id = (select auth.uid()) and p_outcome = 'completed' and v_deal.stage = 'delivered'
  ) then
    raise exception 'Not allowed';
  end if;

  update public.deals set status = p_outcome, closed_at = now() where id = p_deal;
end;
$$;

-- ------------------------------------------------------------------
-- Row Level Security
-- ------------------------------------------------------------------
alter table public.profiles enable row level security;
alter table public.shoppers enable row level security;
alter table public.requests enable row level security;
alter table public.quotes enable row level security;
alter table public.deals enable row level security;
alter table public.messages enable row level security;
alter table public.ratings enable row level security;
alter table public.wishlist enable row level security;
alter table public.saved_searches enable row level security;

-- profiles: yourself, the person on the other side of your deals, admins
create policy "profiles: read own, deal partners, admin" on public.profiles
  for select to authenticated
  using (
    id = (select auth.uid())
    or public.is_admin()
    or exists (
      select 1 from public.deals d
      where (d.client_id = profiles.id and d.shopper_id = (select auth.uid()))
         or (d.shopper_id = profiles.id and d.client_id = (select auth.uid()))
    )
  );
create policy "profiles: edit own" on public.profiles
  for update to authenticated
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());

-- shoppers: vetted cards are public; a shopper sees and edits their own;
-- admins manage all
create policy "shoppers: public cards" on public.shoppers
  for select to anon
  using (vetted);
create policy "shoppers: cards, own, admin" on public.shoppers
  for select to authenticated
  using (vetted or id = (select auth.uid()) or public.is_admin());
create policy "shoppers: edit own" on public.shoppers
  for update to authenticated
  using (id = (select auth.uid()) or public.is_admin())
  with check (id = (select auth.uid()) or public.is_admin());
create policy "shoppers: admin adds" on public.shoppers
  for insert to authenticated
  with check (public.is_admin());
create policy "shoppers: admin removes" on public.shoppers
  for delete to authenticated
  using (public.is_admin());

-- requests: the client's own; vetted shoppers see open requests sent to
-- them or to anyone, plus the ones they have a deal on; admins all
create policy "requests: read" on public.requests
  for select to authenticated
  using (
    client_id = (select auth.uid())
    or public.is_admin()
    or (
      public.is_vetted_shopper()
      and status in ('open', 'quoted')
      and (shopper_id is null or shopper_id = (select auth.uid()))
    )
    or exists (
      select 1 from public.deals d
      where d.request_id = requests.id and d.shopper_id = (select auth.uid())
    )
  );
create policy "requests: create own" on public.requests
  for insert to authenticated
  with check (client_id = (select auth.uid()) and status = 'open');
create policy "requests: edit own" on public.requests
  for update to authenticated
  using (client_id = (select auth.uid()) or public.is_admin())
  with check (client_id = (select auth.uid()) or public.is_admin());

-- quotes: the shopper's own; the client sees quotes on their requests
create policy "quotes: read" on public.quotes
  for select to authenticated
  using (
    shopper_id = (select auth.uid())
    or public.is_admin()
    or exists (
      select 1 from public.requests r
      where r.id = quotes.request_id and r.client_id = (select auth.uid())
    )
  );
create policy "quotes: vetted shoppers quote" on public.quotes
  for insert to authenticated
  with check (
    shopper_id = (select auth.uid())
    and status = 'pending'
    and public.is_vetted_shopper()
    and exists (
      select 1 from public.requests r
      where r.id = quotes.request_id
        and r.status in ('open', 'quoted')
        and (r.shopper_id is null or r.shopper_id = (select auth.uid()))
        and r.client_id <> (select auth.uid())
    )
  );
create policy "quotes: edit own" on public.quotes
  for update to authenticated
  using (shopper_id = (select auth.uid()) or public.is_admin())
  with check (shopper_id = (select auth.uid()) or public.is_admin());

-- deals: the two people on it, and admins (changes go through the functions)
create policy "deals: members read" on public.deals
  for select to authenticated
  using (client_id = (select auth.uid()) or shopper_id = (select auth.uid()) or public.is_admin());

-- messages: the two people on an open deal (admins can read)
create policy "messages: members read" on public.messages
  for select to authenticated
  using (public.is_deal_member(deal_id) or public.is_admin());
create policy "messages: members send" on public.messages
  for insert to authenticated
  with check (
    sender_id = (select auth.uid())
    and kind = 'user'
    and public.is_deal_member(deal_id)
    and exists (select 1 from public.deals d where d.id = messages.deal_id and d.status = 'active')
  );

-- ratings: public to read; the client rates their own deal once delivered
create policy "ratings: public" on public.ratings
  for select to anon, authenticated
  using (true);
create policy "ratings: client rates delivered deal" on public.ratings
  for insert to authenticated
  with check (
    client_id = (select auth.uid())
    and exists (
      select 1 from public.deals d
      where d.id = ratings.deal_id
        and d.client_id = (select auth.uid())
        and d.shopper_id = ratings.shopper_id
        and d.stage = 'delivered'
        and d.status in ('active', 'completed')
    )
  );
create policy "ratings: admin removes" on public.ratings
  for delete to authenticated
  using (public.is_admin());

-- wishlist and saved searches: your own only
create policy "wishlist: own" on public.wishlist
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));
create policy "saved searches: own" on public.saved_searches
  for all to authenticated
  using (user_id = (select auth.uid()))
  with check (user_id = (select auth.uid()));

-- ------------------------------------------------------------------
-- Access for the app (the rules above still apply on top)
-- ------------------------------------------------------------------
grant usage on schema public to anon, authenticated;
grant usage on type public.user_role, public.item_condition, public.request_status,
  public.quote_status, public.deal_stage, public.deal_status to anon, authenticated;

grant select on public.shoppers, public.ratings to anon;

grant select, update on public.profiles to authenticated;
grant select, insert, update, delete on public.shoppers to authenticated;
grant select, insert, update on public.requests to authenticated;
grant select, insert, update on public.quotes to authenticated;
grant select on public.deals to authenticated;
grant select, insert on public.messages to authenticated;
grant select, insert, delete on public.ratings to authenticated;
grant select, insert, delete on public.wishlist to authenticated;
grant select, insert, delete on public.saved_searches to authenticated;

-- functions: signed-in people only
revoke execute on all functions in schema public from public, anon;
grant execute on function
  public.is_admin(),
  public.is_trusted(),
  public.is_vetted_shopper(),
  public.is_deal_member(uuid),
  public.accept_quote(uuid),
  public.set_deal_stage(uuid, public.deal_stage),
  public.close_deal(uuid, public.deal_status)
to authenticated;

-- live chat: new messages are sent to the open chat straight away
alter publication supabase_realtime add table public.messages;
