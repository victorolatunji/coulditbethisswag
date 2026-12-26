-- Strikes for shoppers and clients (HEIS, 25 Dec 2026), only given by our team:
-- - 2 strikes: no new quotes (shopper) or new requests (client) for 30 days,
--   or until an appeal is approved. The strikes stay.
-- - 3 strikes, or clear fraud: suspended until our team lifts it.
-- - One strike drops off after 6 months with no new ones.
-- - Each strike can be appealed once. Deals already running can be finished.
-- Someone who is both has separate strikes on each side.

create table public.strikes (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  side text not null check (side in ('client', 'shopper')),
  reason text not null check (char_length(reason) between 3 and 1000), -- they see this
  deal_id uuid references public.deals (id) on delete set null,
  flag_id uuid unique references public.chat_flags (id) on delete set null, -- the chat flag it came from
  fraud boolean not null default false, -- clear fraud: suspended at once
  status text not null default 'active' check (status in ('active', 'removed', 'expired')),
  appeal text check (char_length(appeal) <= 500),
  appeal_status text check (appeal_status in ('open', 'kept', 'removed')),
  created_at timestamptz not null default now(),
  ended_at timestamptz
);
create index strikes_user_idx on public.strikes (user_id, side, status);
create index strikes_appeals_idx on public.strikes (created_at) where appeal_status = 'open';

-- what a client's strikes come to (a shopper's are on their shopper card)
create table public.client_limits (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  strikes integer not null default 0,
  paused_until timestamptz, -- no new requests until then
  suspended boolean not null default false
);
alter table public.shoppers add column paused_until timestamptz; -- goes with quoting_paused

alter table public.strikes enable row level security;
alter table public.client_limits enable row level security;
revoke all on public.strikes, public.client_limits from public, anon, authenticated;
grant select on public.strikes, public.client_limits to authenticated;
create policy "strikes: own, admin" on public.strikes
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "client limits: own, admin" on public.client_limits
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());

-- same as before, plus paused_until
create or replace function public.guard_shopper()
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
    or new.handle is distinct from old.handle
    or new.cant_get_count is distinct from old.cant_get_count
    or new.flagged is distinct from old.flagged
    or new.vetting_applied_at is distinct from old.vetting_applied_at
    or new.strikes is distinct from old.strikes
    or new.quoting_paused is distinct from old.quoting_paused
    or new.paused_until is distinct from old.paused_until
    or new.suspended is distinct from old.suspended then
    raise exception 'Only an admin can change that';
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------------
-- The strikes given so far (shoppers only, kept on the chat flags)
-- ------------------------------------------------------------------
insert into public.strikes (user_id, side, reason, deal_id, flag_id, status, appeal, appeal_status, created_at, ended_at)
select f.sender_id, 'shopper', left(rpad(f.original, greatest(char_length(f.original), 3), '.'), 1000), f.deal_id, f.id,
  case when f.appeal_status = 'removed' then 'removed' else 'active' end, f.appeal, f.appeal_status,
  coalesce(f.decided_at, f.created_at), case when f.appeal_status = 'removed' then now() end
from public.chat_flags f
join public.shoppers s on s.id = f.sender_id
where f.status = 'strike';

update public.shoppers s set
  strikes = c.n,
  paused_until = case when c.n >= 2 and c.last + interval '30 days' > now() then c.last + interval '30 days' end,
  quoting_paused = c.n >= 2 and c.last + interval '30 days' > now()
from (select sh.id, count(k.id)::integer as n, max(k.created_at) as last
  from public.shoppers sh left join public.strikes k on k.user_id = sh.id and k.side = 'shopper' and k.status = 'active' group by sh.id) c
where c.id = s.id and (s.strikes <> c.n or s.quoting_paused);

-- ------------------------------------------------------------------
-- Giving and removing
-- ------------------------------------------------------------------
create function public.count_strikes(p_user uuid, p_side text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer from public.strikes where user_id = p_user and side = p_side and status = 'active';
$$;

-- Adds one and does what follows from it. For other database functions:
-- people can't call it. Our team uses give_strike or decide_flag.
create function public.add_strike(p_user uuid, p_side text, p_reason text, p_deal uuid default null, p_fraud boolean default false, p_flag uuid default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_n integer;
  v_suspend boolean;
  v_was boolean;
  v_until timestamptz;
  v_what text;
begin
  -- one at a time for each person
  perform 1 from public.profiles where id = p_user and role <> 'admin' for update;
  if not found then
    raise exception 'This account can''t get a strike.';
  end if;
  if p_side is null or p_side not in ('client', 'shopper')
    or (p_side = 'shopper' and not exists (select 1 from public.shoppers where id = p_user)) then
    raise exception 'This account can''t get a strike.';
  end if;
  insert into public.strikes (user_id, side, reason, deal_id, flag_id, fraud)
  values (p_user, p_side, left(btrim(coalesce(p_reason, '')), 1000), p_deal, p_flag, coalesce(p_fraud, false))
  returning id into v_id;

  v_n := public.count_strikes(p_user, p_side);
  v_suspend := v_n >= 3 or coalesce(p_fraud, false);
  v_until := case when v_n >= 2 then now() + interval '30 days' end;
  if p_side = 'shopper' then
    select suspended into v_was from public.shoppers where id = p_user;
    update public.shoppers set strikes = v_n, suspended = suspended or v_suspend,
      paused_until = coalesce(v_until, paused_until), quoting_paused = quoting_paused or v_until is not null
    where id = p_user;
    if v_suspend then
      -- nobody can accept these any more; deals already running go on
      update public.quotes set status = 'withdrawn' where shopper_id = p_user and status = 'pending';
    end if;
  else
    insert into public.client_limits (user_id) values (p_user) on conflict do nothing;
    select suspended into v_was from public.client_limits where user_id = p_user;
    update public.client_limits set strikes = v_n, suspended = suspended or v_suspend, paused_until = coalesce(v_until, paused_until)
    where user_id = p_user;
    if v_suspend then
      update public.quotes q set status = 'declined' from public.requests r
      where r.id = q.request_id and r.client_id = p_user and r.status in ('open', 'quoted') and q.status in ('pending', 'expired');
      update public.requests set status = 'closed' where client_id = p_user and status in ('open', 'quoted', 'review');
    end if;
  end if;

  begin
    v_what := case when p_side = 'shopper' then 'Quoting' else 'New requests' end;
    perform public.queue_push(p_user, p_side,
      case when v_suspend or v_was then case when p_side = 'shopper' then 'Your shopper account is suspended' else 'Your account is suspended' end
        when v_until is not null then v_what || ' paused until ' || to_char(v_until, 'FMDD Mon')
        else 'You got a strike' end,
      'See why in your Profile. You can appeal.',
      case when p_side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null,
      case when p_side = 'shopper' then 'deals' else 'messages' end);
  exception when others then
    raise warning 'push: %', sqlerrm;
  end;
  return v_id;
end;
$$;

-- our team, on anyone
create function public.give_strike(p_user uuid, p_side text, p_reason text, p_deal uuid default null, p_fraud boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if char_length(btrim(coalesce(p_reason, ''))) < 5 then
    raise exception 'Say why. They see this.';
  end if;
  perform 1 from public.profiles where id = p_user for update;
  if exists (select 1 from public.strikes where user_id = p_user and side = p_side and flag_id is null and reason = left(btrim(p_reason), 1000) and created_at > now() - interval '2 minutes') then
    raise exception 'You just gave this strike.';
  end if;
  perform public.add_strike(p_user, p_side, p_reason, p_deal, p_fraud);
end;
$$;

-- a strike is taken back: that lifts the pause, and a suspension that hung on it
create function public.remove_strike(p_strike uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.strikes;
  v_n integer;
  v_stay boolean;
begin
  select * into k from public.strikes where id = p_strike;
  perform 1 from public.profiles where id = k.user_id for update;
  update public.strikes set status = 'removed', ended_at = now() where id = p_strike and status <> 'removed';
  if not found then
    return;
  end if;
  v_n := public.count_strikes(k.user_id, k.side);
  v_stay := v_n >= 3 or exists (select 1 from public.strikes where user_id = k.user_id and side = k.side and status = 'active' and fraud);
  if k.side = 'shopper' then
    update public.shoppers set strikes = v_n, quoting_paused = false, paused_until = null, suspended = suspended and v_stay where id = k.user_id;
  else
    update public.client_limits set strikes = v_n, paused_until = null, suspended = suspended and v_stay where user_id = k.user_id;
  end if;
end;
$$;

-- our team lets a suspended person back in. The strikes stay.
create function public.lift_suspension(p_user uuid, p_side text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_side = 'shopper' then
    update public.shoppers set suspended = false, quoting_paused = false, paused_until = null where id = p_user and suspended;
  else
    update public.client_limits set suspended = false, paused_until = null where user_id = p_user and suspended;
  end if;
  if not found then
    raise exception 'Already lifted';
  end if;
  perform public.queue_push(p_user, p_side, 'Your account is open again', case when p_side = 'shopper' then 'You can send quotes.' else 'You can send requests.' end,
    case when p_side = 'shopper' then '/shopper' else '/me' end, 'strike', null, case when p_side = 'shopper' then 'deals' else 'messages' end);
end;
$$;

-- ------------------------------------------------------------------
-- Appeals
-- ------------------------------------------------------------------
create function public.appeal_strike(p_strike uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.strikes;
begin
  select * into k from public.strikes where id = p_strike for update;
  if not found or auth.uid() is null or k.user_id <> auth.uid() or k.status <> 'active' then
    raise exception 'Not allowed';
  end if;
  if k.appeal_status is not null then
    raise exception 'You''ve already appealed this one';
  end if;
  if char_length(btrim(coalesce(p_text, ''))) < 5 then
    raise exception 'Tell us what happened';
  end if;
  update public.strikes set appeal = left(btrim(p_text), 500), appeal_status = 'open' where id = p_strike;
  update public.chat_flags set appeal = left(btrim(p_text), 500), appeal_status = 'open' where id = k.flag_id;
  perform public.push_team('A strike was appealed', initcap(k.side), '/admin/reports?tab=strikes', 'appeal-' || k.id);
end;
$$;

create function public.decide_strike(p_strike uuid, p_remove boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.strikes;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_remove is null then
    raise exception 'Pick an answer.';
  end if;
  -- the person first, then the strike: the same order as everywhere else
  perform 1 from public.profiles p join public.strikes s on s.user_id = p.id where s.id = p_strike for update of p;
  select * into k from public.strikes where id = p_strike for update;
  if not found or k.appeal_status is distinct from 'open' then
    raise exception 'No appeal waiting';
  end if;
  update public.strikes set appeal_status = case when p_remove then 'removed' else 'kept' end where id = p_strike;
  update public.chat_flags set appeal_status = case when p_remove then 'removed' else 'kept' end where id = k.flag_id;
  if p_remove then
    perform public.remove_strike(p_strike);
  end if;
  perform public.queue_push(k.user_id, k.side, case when p_remove then 'Your strike was removed' else 'Your strike stays' end,
    case when p_remove then 'We agreed with your appeal.' else 'We looked at your appeal.' end,
    case when k.side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null, case when k.side = 'shopper' then 'deals' else 'messages' end);
end;
$$;

-- ------------------------------------------------------------------
-- The old steps, now with the same strikes behind them
-- ------------------------------------------------------------------
-- a flag that becomes a strike (from the chat, or a receipt) counts as one
create function public.strike_from_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.sender_id is not null and not exists (select 1 from public.strikes where flag_id = new.id) then
    perform public.add_strike(new.sender_id,
      case when exists (select 1 from public.deals d where d.id = new.deal_id and d.shopper_id = new.sender_id) then 'shopper' else 'client' end,
      rpad(new.original, greatest(char_length(new.original), 3), '.'), new.deal_id, false, new.id);
  end if;
  return null;
end;
$$;
create trigger flags_strike_added after insert on public.chat_flags
  for each row when (new.status = 'strike') execute function public.strike_from_flag();
create trigger flags_strike_given after update of status on public.chat_flags
  for each row when (new.status = 'strike' and old.status <> 'strike') execute function public.strike_from_flag();

-- decide_receipt calls this right after it adds the flag, which already
-- counted the strike. It only counts again; use add_strike for a new one.
create or replace function public.apply_strikes(p_shopper uuid, p_change integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.shoppers set strikes = public.count_strikes(p_shopper, 'shopper') where id = p_shopper;
$$;

-- a chat flag: dismiss it, or give a strike. Clients too now.
drop function public.decide_flag(uuid, boolean);
create function public.decide_flag(p_flag uuid, p_strike boolean, p_fraud boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.chat_flags;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into f from public.chat_flags where id = p_flag for update;
  if not found or f.status <> 'open' then
    raise exception 'Already decided';
  end if;
  if p_strike and f.sender_id is null then
    raise exception 'This account is gone. Dismiss this one.';
  end if;
  if p_strike and p_fraud then
    perform public.add_strike(f.sender_id,
      case when exists (select 1 from public.deals d where d.id = f.deal_id and d.shopper_id = f.sender_id) then 'shopper' else 'client' end,
      rpad(f.original, greatest(char_length(f.original), 3), '.'), f.deal_id, true, f.id);
  end if;
  update public.chat_flags
    set status = case when p_strike then 'strike' else 'dismissed' end, decided_at = now()
    where id = p_flag;
end;
$$;

-- kept for pages opened before this update
create or replace function public.appeal_flag(p_flag uuid, p_text text)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.appeal_strike((select id from public.strikes where flag_id = p_flag), p_text);
$$;
create or replace function public.decide_appeal(p_flag uuid, p_remove boolean)
returns void
language sql
security definer
set search_path = ''
as $$
  select public.decide_strike((select id from public.strikes where flag_id = p_flag), p_remove);
$$;

-- ------------------------------------------------------------------
-- What a pause stops
-- ------------------------------------------------------------------
-- no new requests from a paused or suspended client
create function public.check_client_limits()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  l public.client_limits;
begin
  select * into l from public.client_limits where user_id = new.client_id;
  if l.suspended then
    raise exception 'Your account is suspended.' using errcode = 'P0452';
  elsif l.paused_until > now() then
    raise exception 'New requests are paused until %.', to_char(l.paused_until, 'FMDD Mon') using errcode = 'P0452';
  end if;
  return new;
end;
$$;
create trigger requests_limits before insert on public.requests
  for each row execute function public.check_client_limits();

-- every 10 minutes: pauses that are over, strikes that drop off, and
-- requests we didn't approve a month ago
create function public.strike_timers()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  p record;
begin
  for p in update public.shoppers set quoting_paused = false, paused_until = null where paused_until <= now() returning id, suspended loop
    if not p.suspended then
      perform public.queue_push(p.id, 'shopper', 'You can quote again', 'Your pause is over.', '/shopper/requests', 'strike', null, 'deals');
    end if;
  end loop;
  for p in update public.client_limits set paused_until = null where paused_until <= now() returning user_id, suspended loop
    if not p.suspended then
      perform public.queue_push(p.user_id, 'client', 'You can send requests again', 'Your pause is over.', '/request', 'strike', null, 'messages');
    end if;
  end loop;

  -- 6 months since the last strike, or since the last one dropped off: the
  -- oldest goes. Not while suspended.
  for p in
    select k.user_id, k.side, (array_agg(k.id order by k.created_at) filter (where k.status = 'active'))[1] as oldest
    from public.strikes k
    left join public.shoppers s on s.id = k.user_id and k.side = 'shopper'
    left join public.client_limits l on l.user_id = k.user_id and k.side = 'client'
    where k.status <> 'removed' and not coalesce(s.suspended, l.suspended, false)
    group by k.user_id, k.side
    having bool_or(k.status = 'active') and greatest(max(k.created_at), max(k.ended_at)) <= now() - interval '6 months'
  loop
    perform 1 from public.profiles where id = p.user_id for update;
    update public.strikes set status = 'expired', ended_at = now() where id = p.oldest and status = 'active';
    if p.side = 'shopper' then
      update public.shoppers set strikes = public.count_strikes(p.user_id, 'shopper') where id = p.user_id;
    else
      update public.client_limits set strikes = public.count_strikes(p.user_id, 'client') where user_id = p.user_id;
    end if;
  end loop;

  update public.requests set status = 'closed' where status = 'declined' and updated_at < now() - interval '30 days';
end;
$$;
select cron.schedule('strike-timers', '6-56/10 * * * *', 'select public.strike_timers()');

-- ------------------------------------------------------------------
-- Red numbers: same as before, plus requests to check, appeals from the
-- strikes, and a request we didn't approve until the client puts it away.
-- A paused or suspended shopper still sees their running deals' numbers.
-- ------------------------------------------------------------------
create or replace function public.team_counts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
    'reports',
    (select count(*) from public.deal_reports where status = 'open')
    + (select count(*) from public.chat_flags where status = 'open')
    + (select count(*) from public.strikes where appeal_status = 'open'),
    'reviews',
    (select count(*) from public.deals where status = 'active' and escalated_at is not null and escalation_done_at is null)
    + (select count(*) from public.requests where status = 'review')
    + (select count(distinct f.request_id) from public.request_flags f join public.requests r on r.id = f.request_id
        where f.status = 'open' and r.status in ('open', 'quoted', 'accepted')),
    -- people applying to be a shopper, and shoppers asking to be vetted
    'accounts',
    (select count(*) from public.shoppers where not vetted and vetting_applied_at is not null)
    + (select count(*) from public.shopper_applications where status = 'waiting'),
    -- deals that stopped moving, or with a receipt to check
    'stuck', (select count(*) from public.deals d where public.is_stuck(d)
      or exists (select 1 from public.deal_receipts r where r.deal_id = d.id and r.status = 'waiting')),
    'emails', (select count(*) from public.email_jobs where status = 'failed'),
    'support', (select count(*) from public.support_chats where waiting_since is not null)
  );
$$;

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
    + (select count(*) from public.requests r where r.client_id = v_me
        and (r.status = 'declined' or (r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))))
    + public.unread_deals(v_me, false),
    'team', public.unread_team(v_me, 'client')
  );

  -- shopper side: deals still running stay on the Deals menu until they end
  if exists (select 1 from public.shoppers s where s.id = v_me) then
    v_out := v_out || jsonb_build_object(
      'live', (select count(*) from public.deals d where d.shopper_id = v_me and d.status = 'active'),
      'deals', public.unread_deals(v_me, true) + public.receipts_wanted(v_me),
      'team_shop', public.unread_team(v_me, 'shopper')
    );
  end if;

  if exists (select 1 from public.shoppers s where s.id = v_me and not s.suspended and not s.quoting_paused) then
    v_out := v_out || jsonb_build_object(
      'requests',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.client_id <> v_me
          and (r.shopper_id is null or r.shopper_id = v_me)
          and not exists (select 1 from public.cleared_requests c where c.request_id = r.id and c.shopper_id = v_me)
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me)),
      -- requests sent to me personally that I haven't quoted yet
      'for_me',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.shopper_id = v_me
          and r.turned_down_at is null
          and r.client_id <> v_me
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me))
    );
  end if;

  if public.is_admin() then
    v_out := v_out || public.team_counts();
  end if;
  return v_out;
end;
$$;

create or replace function public.push_badge(p_user uuid, p_side text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select case when p_side = 'own' then
    (select coalesce(sum(value::bigint), 0) from jsonb_each_text(public.team_counts()))
  else public.unread_deals(p_user, p_side = 'shopper') + public.unread_team(p_user, p_side) + case when p_side = 'shopper' then
    (select count(*) from public.requests r
      where r.status in ('open', 'quoted') and r.shopper_id = p_user and r.client_id <> p_user
        and r.turned_down_at is null
        and exists (select 1 from public.shoppers s where s.id = p_user and not s.suspended and not s.quoting_paused)
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = p_user))
    + public.receipts_wanted(p_user)
  else
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = p_user and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = p_user
        and (r.status = 'declined' or (r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))))
  end end::integer;
$$;

-- ------------------------------------------------------------------
-- A paused or suspended shopper can't get new deals any other way
-- ------------------------------------------------------------------
-- quotes still open from shoppers suspended before today
update public.quotes q set status = 'withdrawn' from public.shoppers s
where s.id = q.shopper_id and s.suspended and q.status::text in ('pending', 'expired');

-- while paused or suspended, the only change to a quote is taking it back
create function public.check_quote_allowed()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.status = 'pending' and not public.is_trusted()
    and exists (select 1 from public.shoppers s where s.id = new.shopper_id and (s.suspended or s.quoting_paused)) then
    raise exception 'Quoting is paused. See your profile.';
  end if;
  return new;
end;
$$;
create trigger quotes_check_allowed before update on public.quotes
  for each row execute function public.check_quote_allowed();

-- the last word, however a quote is accepted (a payment that was already
-- running is given back, like for any quote that closed meanwhile)
create function public.check_deal_shopper()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if exists (select 1 from public.shoppers s where s.id = new.shopper_id and s.suspended) then
    raise exception 'This quote is no longer available';
  end if;
  return new;
end;
$$;
create trigger deals_check_shopper before insert on public.deals
  for each row execute function public.check_deal_shopper();

-- a client still sees the name of the shopper on their deal
create function public.my_deal_shopper(p_shopper uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.deals d where d.shopper_id = p_shopper and d.client_id = auth.uid());
$$;
drop policy "shoppers: cards, own, admin" on public.shoppers;
create policy "shoppers: cards, own, admin" on public.shoppers
  for select to authenticated
  using (not suspended or id = (select auth.uid()) or public.is_admin() or public.my_deal_shopper(id));
revoke execute on function public.check_quote_allowed(), public.check_deal_shopper(), public.my_deal_shopper(uuid) from public, anon, authenticated;
grant execute on function public.my_deal_shopper(uuid) to authenticated;

revoke execute on function public.count_strikes(uuid, text), public.add_strike(uuid, text, text, uuid, boolean, uuid),
  public.give_strike(uuid, text, text, uuid, boolean), public.remove_strike(uuid), public.lift_suspension(uuid, text),
  public.appeal_strike(uuid, text), public.decide_strike(uuid, boolean), public.strike_from_flag(), public.decide_flag(uuid, boolean, boolean),
  public.check_client_limits(), public.strike_timers() from public, anon, authenticated;
grant execute on function public.give_strike(uuid, text, text, uuid, boolean), public.lift_suspension(uuid, text), public.appeal_strike(uuid, text),
  public.decide_strike(uuid, boolean), public.decide_flag(uuid, boolean, boolean) to authenticated;
