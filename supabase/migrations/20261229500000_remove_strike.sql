-- Our team can take a strike off without waiting for an appeal (HEIS, 26 Dec 2026).
-- What follows is the same as when an appeal is won: the pause ends, and a
-- suspension that hung on it too.
create function public.take_off_strike(p_strike uuid)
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
  perform public.queue_push(k.user_id, k.side, 'Your strike was removed', 'Our team took it off.',
    case when k.side = 'shopper' then '/shopper/profile' else '/me' end, 'strike', null, case when k.side = 'shopper' then 'deals' else 'messages' end);
end;
$$;
revoke execute on function public.take_off_strike(uuid) from public, anon, authenticated;
grant execute on function public.take_off_strike(uuid) to authenticated;

-- ------------------------------------------------------------------
-- Fraud (HEIS, 26 Dec 2026): a shopper suspended for fraud has their deals
-- frozen. Nothing moves and nobody is paid until our team decides each one:
-- cancel and refund, or let it finish. The client only sees "Checking".
-- (Payments stop by themselves while frozen_at is set: see plan_money.)
-- ------------------------------------------------------------------
alter table public.deals add column if not exists frozen_at timestamptz;

create function public.freeze_deals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ids uuid[];
begin
  select array_agg(d.id) into v_ids from (
    select x.id from public.deals x
    where x.shopper_id = new.user_id and x.frozen_at is null
      and (x.status = 'active'
        -- finished, but their pay hasn't all gone out yet
        or (x.status = 'completed' and x.pay_state = 'paid' and not exists (
          select 1 from public.money_moves m where m.deal_id = x.id and m.kind = 'payout' and m.why = 'end' and m.status = 'sent')))
    order by x.id for update) d;
  if v_ids is null then
    return null;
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
    || ' with ' || left((select name from public.shoppers where id = new.user_id), 40), '/admin/reports?tab=strikes', 'frozen-' || new.user_id);
  return null;
end;
$$;
revoke execute on function public.freeze_deals() from public, anon, authenticated;
create trigger strikes_freeze_deals after insert on public.strikes
  for each row when (new.fraud and new.side = 'shopper') execute function public.freeze_deals();

-- Nobody but our team moves a frozen deal before it ships. Once it's on its
-- way it can still arrive, and the client can still finish or report it.
create function public.keep_frozen()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.frozen_at is not null and new.frozen_at is not null then
    if old.status = 'active' and old.stage < 'shipped' and auth.uid() is not null and not public.is_admin()
      and (new.stage, new.status, new.cancel_requested_at, new.escalated_at) is distinct from (old.stage, old.status, old.cancel_requested_at, old.escalated_at) then
      raise exception 'Our team is checking this deal. Nothing changes until they''re done.';
    end if;
    if new.status in ('cancelled', 'refunded') then
      new.frozen_at := null; -- decided
    end if;
  end if;
  return new;
end;
$$;
revoke execute on function public.keep_frozen() from public, anon, authenticated;
create trigger deals_keep_frozen before update on public.deals
  for each row when (old.frozen_at is not null) execute function public.keep_frozen();

-- the shopper's own steps that aren't on the deal itself
create function public.keep_frozen_steps()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if auth.uid() is not null and not public.is_admin() and exists (
    select 1 from public.deals where id = new.deal_id and frozen_at is not null and status = 'active' and stage < 'shipped') then
    raise exception 'Our team is checking this deal. Nothing changes until they''re done.';
  end if;
  return new;
end;
$$;
revoke execute on function public.keep_frozen_steps() from public, anon, authenticated;
create trigger buyers_keep_frozen before insert or update on public.deal_buyers
  for each row execute function public.keep_frozen_steps();
create trigger price_asks_keep_frozen before insert or update on public.price_asks
  for each row execute function public.keep_frozen_steps();

-- Our team's answer for one frozen deal.
create function public.decide_frozen(p_deal uuid, p_finish boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_finish is null then
    raise exception 'Pick an answer.';
  end if;
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.frozen_at is null or d.status not in ('active', 'completed') then
    raise exception 'Already decided. Refresh the page.';
  end if;
  if d.payout_hold then
    raise exception 'The client reported a problem. Decide the report first.';
  end if;

  if p_finish and d.status = 'active' and d.stage >= 'shipped' then
    raise exception 'Wait until the client has the piece. Then you can pay the shopper.';
  end if;

  if p_finish then
    update public.deals set frozen_at = null, moved_at = case when status = 'active' then now() else moved_at end where id = p_deal;
    if d.status = 'active' then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (p_deal, null, 'system', 'Our team finished checking. The deal carries on.');
    else
      perform public.queue_push(d.shopper_id, 'shopper', 'Your pay is no longer on hold', left(d.title, 80), '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, 'deals');
    end if;
    return;
  end if;

  -- (an email goes to both by itself for a deal that was still open)
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Deal cancelled by our team. ' || public.refund_words(d, false));
  update public.deals
    set status = case when d.status = 'active' and d.stage < 'shipped' then 'cancelled'::public.deal_status else 'refunded'::public.deal_status end,
        end_reason = 'admin', ended_by = (select auth.uid()), closed_at = now(), cancel_request_reason = null, cancel_requested_at = null
    where id = p_deal;
  if d.status = 'completed' then
    update public.shoppers set finds = greatest(finds - 1, 0) where id = d.shopper_id;
    perform public.queue_deal_email(p_deal, 'client', 'ended', p_deal || ':team', jsonb_build_object('by', 'admin', 'reason', 'admin'));
    perform public.queue_deal_email(p_deal, 'shopper', 'ended', p_deal || ':team', jsonb_build_object('by', 'admin', 'reason', 'admin'));
  end if;
end;
$$;
revoke execute on function public.decide_frozen(uuid, boolean) from public, anon, authenticated;
grant execute on function public.decide_frozen(uuid, boolean) to authenticated;

-- The timers leave a frozen deal alone. Same functions as before, plus that.
CREATE OR REPLACE FUNCTION public.cancel_unstarted()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d record;
begin
  for d in
    select x.id from public.deals x
    where x.status = 'active' and x.stage = 'accepted' and x.moved_at < now() - interval '3 days' and x.cancel_requested_at is null
      and not x.luxury and x.frozen_at is null
      and exists (
        select 1 from public.email_jobs j
        where j.key = 'start_last:shopper:' || x.id || ':' || extract(epoch from x.moved_at)::bigint
          and j.created_at < now() - interval '12 hours')
    for update of x skip locked
  loop
    insert into public.messages (deal_id, sender_id, kind, body)
    values (d.id, null, 'system',
      'Deal cancelled: the shopper didn''t start within 3 days. If it was paid for, the client gets a full refund.');
    update public.deals set status = 'cancelled', end_reason = 'not_started', closed_at = now() where id = d.id;
    perform public.email_both(d.id, 'not_started');
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION public.last_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d record;
begin
  for d in
    select id, moved_at from public.deals
    where status = 'active' and stage = 'accepted' and moved_at < now() - interval '2 days'
      and cancel_requested_at is null and not luxury and frozen_at is null
  loop
    if public.queue_deal_email(d.id, 'shopper', 'start_last', d.id || ':' || extract(epoch from d.moved_at)::bigint) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: the shopper has about a day to start, or this deal is cancelled.');
    end if;
  end loop;
  for d in
    select id from public.deals
    where status = 'active' and stage = 'delivered' and not payout_hold
      and delivered_at < now() - case when luxury then interval '6 days' else interval '2 days' end
      and delivered_at > now() - case when luxury then interval '166 hours' else interval '70 hours' end
      and coalesce(public.is_daytime(client_id), true)
  loop
    if public.queue_deal_email(d.id, 'client', 'arrived_last', d.id::text) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: tap Item arrived, or report a problem. This deal finishes by itself within a day.');
    end if;
  end loop;
end;
$$;

CREATE OR REPLACE FUNCTION public.waiting_on_us(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select exists (
    select 1 from public.deals d join public.deal_receipts r on r.deal_id = d.id
    where d.id = p_deal and d.reviewing and r.status = 'waiting')
    or exists (select 1 from public.deals where id = p_deal and frozen_at is not null)
    or public.waiting_to_buy(p_deal) is not null
    or public.price_waiting(p_deal)
    or public.needs_label(p_deal);
$$;

-- an approved receipt doesn't end the check while the deal is frozen: no "Checked" line yet
CREATE OR REPLACE FUNCTION public.end_review()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
begin
  update public.deals set reviewing = false, moved_at = now()
  where id = new.deal_id and reviewing and status = 'active';
  if found then
    insert into public.messages (deal_id, sender_id, kind, body)
    select id, null, 'system', 'The deal is now: Checked. Review done. Next step: shipping.' from public.deals where id = new.deal_id and frozen_at is null;
  end if;
  return null;
end;
$$;

-- the red number on Reports counts frozen deals to decide too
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
    v_out := v_out || jsonb_build_object('reports', (v_out ->> 'reports')::bigint + (select count(*) from public.deals where frozen_at is not null));
  end if;
  return v_out;
end;
$$;
