-- Become a shopper (HEIS, 24 Dec 2026).
--
-- 1. Someone with an account applies on /shopper/apply. One application at a
--    time; after a decline they can apply again 30 days later.
-- 2. An admin approves (they get a shopper card, as a New shopper) or
--    declines, in Admin, Accounts, Applications. Both send an email.
-- 3. New shoppers get a short setup on their Home: profile, home screen,
--    alerts. shoppers.setup_step remembers where they are, so it carries on
--    in the home screen app. Null: done. Shoppers from before don't get it.
-- "Apply to be vetted" is separate and stays as it is.

create table public.shopper_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  name text not null check (char_length(name) between 1 and 60),
  city text not null check (char_length(city) <= 80),
  worlds text[] not null check (cardinality(worlds) between 1 and 3),
  sources text not null check (char_length(sources) between 1 and 300),
  experience text not null check (char_length(experience) between 1 and 600),
  link text check (char_length(link) <= 200 and link ~ '^https?://'),
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create unique index shopper_applications_one_waiting on public.shopper_applications (user_id) where status = 'waiting';
create index shopper_applications_user_idx on public.shopper_applications (user_id, created_at desc);

alter table public.shopper_applications enable row level security;
revoke all on public.shopper_applications from public, anon, authenticated;
grant select on public.shopper_applications to authenticated;
create policy "applications: own, admin" on public.shopper_applications
  for select to authenticated
  using (user_id = (select auth.uid()) or public.is_admin());

-- the setup: 1 profile, 2 home screen, 3 alerts, null done
alter table public.shoppers add column setup_step smallint check (setup_step between 1 and 3);
alter table public.shoppers alter column setup_step set default 1;

-- ------------------------------------------------------------------
-- Applying
-- ------------------------------------------------------------------
create function public.apply_to_shop(
  p_name text, p_city text, p_worlds text[], p_sources text, p_experience text, p_link text, p_adult boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_worlds text[] := array(select distinct w from unnest(p_worlds) w where w ~ '^[a-z0-9]{2,20}$');
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
  v_last public.shopper_applications;
begin
  -- one at a time per person, so a double tap can't send two
  perform 1 from public.profiles where id = v_me for update;
  if not found then
    raise exception 'Sign in first.';
  end if;
  if exists (select 1 from public.shoppers where id = v_me) then
    raise exception 'You''re already a shopper.';
  end if;
  select * into v_last from public.shopper_applications where user_id = v_me order by created_at desc limit 1;
  if v_last.status = 'waiting' then
    raise exception 'You already applied. We''re reviewing it.';
  end if;
  if v_last.status = 'declined' and v_last.decided_at > now() - interval '30 days' then
    raise exception 'You can apply again 30 days after our answer.';
  end if;

  if char_length(btrim(coalesce(p_name, ''))) not between 1 and 60 then
    raise exception 'Add your name.';
  end if;
  if coalesce(p_city, '') !~ '^[^,]+, [A-Z]{2}$' or char_length(p_city) > 80 then
    raise exception 'Pick your city from the list.';
  end if;
  if cardinality(v_worlds) not between 1 and 3 then
    raise exception 'Pick 1 to 3 worlds.';
  end if;
  if char_length(btrim(coalesce(p_sources, ''))) not between 1 and 300 then
    raise exception 'Tell us where you source.';
  end if;
  if char_length(btrim(coalesce(p_experience, ''))) not between 1 and 600 then
    raise exception 'Tell us about your experience.';
  end if;
  if v_link is not null and (v_link !~ '^https?://[^\s]+$' or char_length(v_link) > 200) then
    raise exception 'Check your link.';
  end if;
  if p_adult is not true then
    raise exception 'You need to be 18 or older.';
  end if;

  insert into public.shopper_applications (user_id, name, city, worlds, sources, experience, link)
  values (v_me, btrim(p_name), p_city, v_worlds, btrim(p_sources), btrim(p_experience), v_link);
end;
$$;

-- ------------------------------------------------------------------
-- Approving and declining
-- ------------------------------------------------------------------
-- an email about an application. It never stops the decision itself.
create function public.email_application(p_id uuid, p_user uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.queue_email(p_user, 'shopper', p_kind, p_kind || ':' || p_id, null, '{}');
exception when others then
  raise warning 'email: %', sqlerrm;
end;
$$;

-- a new shopper card settles a waiting application, also when the admin
-- used Make shopper instead of Approve
create function public.shopper_card_made()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  update public.shopper_applications set status = 'approved', decided_at = now()
    where user_id = new.id and status = 'waiting'
    returning id into v_id;
  if v_id is not null then
    perform public.email_application(v_id, new.id, 'shopper_approved');
  end if;
  return new;
end;
$$;
create trigger shoppers_settle_application after insert on public.shoppers
  for each row execute function public.shopper_card_made();

create function public.decide_application(p_id uuid, p_ok boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  a public.shopper_applications;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into a from public.shopper_applications where id = p_id for update;
  if not found or a.status <> 'waiting' then
    raise exception 'This one is already decided.';
  end if;

  if p_ok is true then
    -- a temporary username: they choose their own the first time they open
    -- the shopper side
    insert into public.shoppers (id, handle, handle_chosen, name, city, worlds, photo_url, vetted)
    select p.id, 'new_' || left(replace(p.id::text, '-', ''), 12), false, a.name, a.city, a.worlds, p.avatar_url, false
    from public.profiles p where p.id = a.user_id;
    update public.profiles set role = 'shopper' where id = a.user_id and role = 'client'; -- an admin stays an admin
  else
    update public.shopper_applications set status = 'declined', decided_at = now() where id = a.id;
    perform public.email_application(a.id, a.user_id, 'shopper_declined');
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- Red numbers: applications to look at count on the admin's Accounts.
-- Same as 20261224090000 otherwise.
-- ------------------------------------------------------------------
create or replace function public.badge_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_out jsonb := '{}'::jsonb;
begin
  if v_me is null then
    return v_out;
  end if;

  -- client side
  v_out := v_out || jsonb_build_object(
    'orders',
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = v_me and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = v_me and r.status in ('open', 'quoted') and r.asked_at is not null)
    + public.unread_deals(v_me, false)
  );

  -- shopper side: deals still running stay on the Deals menu until they end
  if exists (select 1 from public.shoppers s where s.id = v_me) then
    v_out := v_out || jsonb_build_object(
      'live', (select count(*) from public.deals d where d.shopper_id = v_me and d.status = 'active')
    );
  end if;

  if exists (select 1 from public.shoppers s where s.id = v_me and not s.suspended and not s.quoting_paused) then
    v_out := v_out || jsonb_build_object(
      'requests',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.client_id <> v_me
          and (r.shopper_id is null or r.shopper_id = v_me)
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me)),
      'deals', public.unread_deals(v_me, true) + public.receipts_wanted(v_me),
      -- requests sent to me personally that I haven't quoted yet
      'for_me',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.shopper_id = v_me
          and r.client_id <> v_me
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me))
    );
  end if;

  -- admin side
  if public.is_admin() then
    v_out := v_out || jsonb_build_object(
      'reports',
      (select count(*) from public.deal_reports where status = 'open')
      + (select count(*) from public.chat_flags where status = 'open' or appeal_status = 'open'),
      'reviews',
      (select count(*) from public.deals where status = 'active' and escalated_at is not null and escalation_done_at is null),
      -- people applying to be a shopper, and shoppers asking to be vetted
      'accounts',
      (select count(*) from public.shoppers where not vetted and vetting_applied_at is not null)
      + (select count(*) from public.shopper_applications where status = 'waiting'),
      -- deals that stopped moving, or with a receipt to check
      'stuck', (select count(*) from public.deals d where public.is_stuck(d)
        or exists (select 1 from public.deal_receipts r where r.deal_id = d.id and r.status = 'waiting')),
      'emails', (select count(*) from public.email_jobs where status = 'failed')
    );
  end if;

  return v_out;
end;
$$;

-- ------------------------------------------------------------------
-- Access
-- ------------------------------------------------------------------
revoke execute on function
  public.apply_to_shop(text, text, text[], text, text, text, boolean), public.decide_application(uuid, boolean),
  public.email_application(uuid, uuid, text), public.shopper_card_made()
  from public, anon, authenticated;
grant execute on function
  public.apply_to_shop(text, text, text[], text, text, text, boolean), public.decide_application(uuid, boolean)
  to authenticated;
