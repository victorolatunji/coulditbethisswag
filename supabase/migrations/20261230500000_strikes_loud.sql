-- Strikes nobody can miss (HEIS, 26 Dec 2026):
--   a new strike, and the answer to an appeal, come with an alert and an email
--   one number on Profile until the appeal is answered or the strike is gone
--   three strikes at most: the third suspends, and then there's nothing to add
--   any suspended shopper: open deals on hold, Vetted badge off. They come back
--   when the strike comes off or our team lets them back in (the badge only
--   when the strike comes off).

alter table public.shoppers add column was_vetted boolean; -- before they were suspended

-- 1 when a strike still needs them, however many there are
create function public.strike_waiting(p_user uuid, p_side text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.strikes where user_id = p_user and side = p_side and status = 'active' and appeal_status is distinct from 'kept')::integer;
$$;

drop trigger strikes_freeze_deals on public.strikes;
drop function public.freeze_deals();

-- A suspended shopper's deals wait for our team (see the remove_strike migration).
create function public.freeze_deals(p_shopper uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select array_agg(d.id) into v_ids from (
    select x.id from public.deals x
    where x.shopper_id = p_shopper and x.frozen_at is null and x.status = 'active' -- finished ones are left alone
    order by x.id for update) d;
  if v_ids is null then
    return;
  end if;
  -- a question between the two of them can't be answered now, and its timer
  -- would end the deal: our team decides instead, and either can ask again
  update public.price_asks set status = 'withdrawn', decided_at = now() where deal_id = any (v_ids) and status = 'asked';
  update public.deals set frozen_at = now(),
      cancel_request_reason = case when cancel_requested_at is not null then null else cancel_request_reason end,
      last_request_stage = case when cancel_requested_at is not null then null else last_request_stage end,
      cancel_requested_at = null
    where id = any (v_ids);
  perform public.push_team('Deals on hold to decide', cardinality(v_ids) || case when cardinality(v_ids) = 1 then ' deal' else ' deals' end
    || ' with ' || left((select name from public.shoppers where id = p_shopper), 40), '/admin/reports?tab=strikes', 'frozen-' || p_shopper);
end;
$$;

-- They're back: what our team hasn't decided yet carries on, and pay restarts by itself.
create function public.unfreeze_deals(p_shopper uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
begin
  for d in select id, status, stage from public.deals where shopper_id = p_shopper and frozen_at is not null order by id for update loop
    update public.deals set frozen_at = null, moved_at = case when d.status = 'active' then now() else moved_at end where id = d.id;
    if d.status = 'active' and d.stage < 'shipped' then -- the client saw Checking
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Our team finished checking. The deal carries on.');
    end if;
  end loop;
end;
$$;

-- three at most: the oldest makes room
create function public.drop_oldest_strike(p_user uuid, p_side text)
returns void
language sql
security definer
set search_path = ''
as $$
  with gone as (
    update public.strikes set status = 'expired', ended_at = now(), appeal_status = case when appeal_status = 'open' then null else appeal_status end
    where status = 'active' and id in (
      select id from public.strikes where user_id = p_user and side = p_side and status = 'active' order by created_at desc offset 2)
    returning flag_id)
  update public.chat_flags set appeal_status = null where appeal_status = 'open' and id in (select flag_id from gone);
$$;

revoke execute on function public.strike_waiting(uuid, text), public.freeze_deals(uuid), public.unfreeze_deals(uuid), public.drop_oldest_strike(uuid, text)
  from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.add_strike(p_user uuid, p_side text, p_reason text, p_deal uuid DEFAULT NULL::uuid, p_fraud boolean DEFAULT false, p_flag uuid DEFAULT NULL::uuid)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  v_id uuid;
  v_n integer;
  v_suspend boolean;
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
  -- already suspended: that was the last one
  if (case when p_side = 'shopper' then (select suspended from public.shoppers where id = p_user)
    else (select suspended from public.client_limits where user_id = p_user) end) then
    return null;
  end if;
  if public.count_strikes(p_user, p_side) >= 3 then
    perform public.drop_oldest_strike(p_user, p_side); -- let back in before this rule
  end if;
  insert into public.strikes (user_id, side, reason, deal_id, flag_id, fraud)
  values (p_user, p_side, left(btrim(coalesce(p_reason, '')), 1000), p_deal, p_flag, coalesce(p_fraud, false))
  returning id into v_id;

  v_n := public.count_strikes(p_user, p_side);
  v_suspend := v_n >= 3 or coalesce(p_fraud, false);
  v_until := case when v_n >= 2 then now() + interval '30 days' end;
  if p_side = 'shopper' then
    update public.shoppers set strikes = v_n, suspended = suspended or v_suspend,
      paused_until = coalesce(v_until, paused_until), quoting_paused = quoting_paused or v_until is not null,
      was_vetted = case when v_suspend then vetted else was_vetted end, vetted = vetted and not v_suspend,
      vetting_applied_at = case when v_suspend then null else vetting_applied_at end
    where id = p_user;
    if v_suspend then
      -- nobody can accept these any more, and deals already running wait for us
      update public.quotes set status = 'withdrawn' where shopper_id = p_user and status = 'pending';
      perform public.freeze_deals(p_user);
    end if;
  else
    insert into public.client_limits (user_id) values (p_user) on conflict do nothing;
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
      case when v_suspend then case when p_side = 'shopper' then 'Your shopper account is suspended' else 'Your account is suspended' end
        when v_until is not null then v_what || ' paused until ' || to_char(v_until, 'FMDD Mon')
        else 'You got a strike' end,
      'Strike ' || v_n || ' of 3. See why in your Profile. You can appeal.',
      case when p_side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null,
      case when p_side = 'shopper' then 'deals' else 'messages' end);
  exception when others then
    raise warning 'push: %', sqlerrm;
  end;
  begin
    perform public.queue_email(p_user, p_side, 'strike', 'strike:' || v_id, null, jsonb_build_object('reason', left(btrim(coalesce(p_reason, '')), 300),
      'n', v_n::text, 'suspended', v_suspend, 'until', case when v_until is not null then to_char(v_until, 'FMDD Mon') end));
  exception when others then
    raise warning 'email: %', sqlerrm;
  end;
  return v_id;
end;
$$;

CREATE OR REPLACE FUNCTION public.give_strike(p_user uuid, p_side text, p_reason text, p_deal uuid DEFAULT NULL::uuid, p_fraud boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  if public.add_strike(p_user, p_side, p_reason, p_deal, p_fraud) is null then
    raise exception 'They''re already suspended.';
  end if;
end;
$$;

CREATE OR REPLACE FUNCTION public.remove_strike(p_strike uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  k public.strikes;
  v_n integer;
  v_stay boolean;
  v_was boolean;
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
    select suspended into v_was from public.shoppers where id = k.user_id;
    update public.shoppers set strikes = v_n, quoting_paused = false, paused_until = null, suspended = suspended and v_stay where id = k.user_id;
    if v_was and not v_stay then
      -- it was a mistake: the badge comes back too
      update public.shoppers set vetted = vetted or coalesce(was_vetted, false), was_vetted = null where id = k.user_id;
      perform public.unfreeze_deals(k.user_id);
    end if;
  else
    update public.client_limits set strikes = v_n, paused_until = null, suspended = suspended and v_stay where user_id = k.user_id;
  end if;
end;
$$;

-- the email with our answer. After the strike is dealt with, so it says how they stand now.
create function public.email_answer(p_strike uuid, p_answer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  k public.strikes;
  v_suspended boolean;
begin
  select * into k from public.strikes where id = p_strike;
  v_suspended := coalesce(case when k.side = 'shopper' then (select suspended from public.shoppers where id = k.user_id)
    else (select suspended from public.client_limits where user_id = k.user_id) end, false);
  perform public.queue_email(k.user_id, k.side, 'strike_answer', 'strike_answer:' || k.id, null, jsonb_build_object('answer', p_answer,
    'reason', left(k.reason, 300), 'n', public.count_strikes(k.user_id, k.side)::text, 'suspended', v_suspended));
exception when others then
  raise warning 'email: %', sqlerrm;
end;
$$;
revoke execute on function public.email_answer(uuid, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.decide_strike(p_strike uuid, p_remove boolean)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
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
  perform public.email_answer(p_strike, case when p_remove then 'approved' else 'rejected' end);
  perform public.queue_push(k.user_id, k.side, case when p_remove then 'Appeal approved' else 'Appeal rejected' end,
    case when p_remove then 'Your strike was removed.' else 'Your strike stays.' end,
    case when k.side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null, case when k.side = 'shopper' then 'deals' else 'messages' end);
end;
$$;

CREATE OR REPLACE FUNCTION public.take_off_strike(p_strike uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  k public.strikes;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  -- the person first, then the strike: the same order as everywhere else
  perform 1 from public.profiles p join public.strikes s on s.user_id = p.id where s.id = p_strike for update of p;
  select * into k from public.strikes where id = p_strike for update;
  if not found or k.status <> 'active' then
    raise exception 'This strike is already gone.';
  end if;
  if k.appeal_status = 'open' then
    perform public.decide_strike(p_strike, true); -- they appealed it: that's our answer
    return;
  end if;
  perform public.remove_strike(p_strike);
  perform public.email_answer(p_strike, 'removed');
  perform public.queue_push(k.user_id, k.side, 'Your strike was removed', 'Our team took it off.',
    case when k.side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null, case when k.side = 'shopper' then 'deals' else 'messages' end);
end;
$$;

CREATE OR REPLACE FUNCTION public.lift_suspension(p_user uuid, p_side text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_side = 'shopper' then
    update public.shoppers set suspended = false, quoting_paused = false, paused_until = null, was_vetted = null where id = p_user and suspended;
  else
    update public.client_limits set suspended = false, paused_until = null where user_id = p_user and suspended;
  end if;
  if not found then
    raise exception 'Already lifted';
  end if;
  -- with 3 they'd have no way to get another: the oldest drops off
  perform public.drop_oldest_strike(p_user, p_side);
  if p_side = 'shopper' then
    update public.shoppers set strikes = public.count_strikes(p_user, p_side) where id = p_user;
    perform public.unfreeze_deals(p_user);
  else
    update public.client_limits set strikes = public.count_strikes(p_user, p_side) where user_id = p_user;
  end if;
  perform public.queue_email(p_user, p_side, 'account_open', 'account_open:' || p_side || ':' || p_user || ':' || extract(epoch from now())::bigint, null, '{}');
  perform public.queue_push(p_user, p_side, 'Your account is open again', case when p_side = 'shopper' then 'You can send quotes.' else 'You can send requests.' end,
    case when p_side = 'shopper' then '/shopper' else '/me' end, 'strike', null, case when p_side = 'shopper' then 'deals' else 'messages' end);
end;
$$;

CREATE OR REPLACE FUNCTION public.badge_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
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
    'team', public.unread_team(v_me, 'client'),
    'me', public.unread_team(v_me, 'client') + public.strike_waiting(v_me, 'client') -- what the Profile menu shows
  );

  -- shopper side: deals still running stay on the Deals menu until they end
  if exists (select 1 from public.shoppers s where s.id = v_me) then
    v_out := v_out || jsonb_build_object(
      'live', (select count(*) from public.deals d where d.shopper_id = v_me and d.status = 'active'),
      'deals', public.unread_deals(v_me, true) + public.receipts_wanted(v_me),
      'team_shop', public.unread_team(v_me, 'shopper'),
      'me_shop', public.unread_team(v_me, 'shopper') + public.strike_waiting(v_me, 'shopper')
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
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me and q.status <> 'withdrawn')),
      -- requests sent to me personally that I haven't quoted yet
      'for_me',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.shopper_id = v_me
          and r.turned_down_at is null
          and r.client_id <> v_me
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me and q.status <> 'withdrawn'))
    );
  end if;

  if public.is_admin() then
    v_out := v_out || public.team_counts();
    v_out := v_out || jsonb_build_object('reports', (v_out ->> 'reports')::bigint + (select count(*) from public.deals where frozen_at is not null));
  end if;
  return v_out;
end;
$$;

CREATE OR REPLACE FUNCTION public.push_badge(p_user uuid, p_side text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select case when p_side = 'own' then
    (select coalesce(sum(value::bigint), 0) from jsonb_each_text(public.team_counts()))
  else public.unread_deals(p_user, p_side = 'shopper') + public.unread_team(p_user, p_side) + public.strike_waiting(p_user, p_side) + case when p_side = 'shopper' then
    (select count(*) from public.requests r
      where r.status in ('open', 'quoted') and r.shopper_id = p_user and r.client_id <> p_user
        and r.turned_down_at is null
        and exists (select 1 from public.shoppers s where s.id = p_user and not s.suspended and not s.quoting_paused)
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = p_user and q.status <> 'withdrawn'))
    + public.receipts_wanted(p_user)
  else
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = p_user and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = p_user
        and (r.status = 'declined' or (r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))))
  end end::integer;
$$;

-- What the old rule left on hold: deals that were already finished, and deals
-- of shoppers who are back.
update public.deals set frozen_at = null where frozen_at is not null and status = 'completed' and closed_at <= frozen_at;
select public.unfreeze_deals(d.shopper_id) from (
  select distinct x.shopper_id from public.deals x join public.shoppers s on s.id = x.shopper_id where x.frozen_at is not null and not s.suspended) d;
