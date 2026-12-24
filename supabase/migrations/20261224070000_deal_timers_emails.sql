-- Deal timers, important emails and tracking (HEIS, 24 Dec 2026).
--
-- Timers (checked every 10 minutes, paused while a cancel request or a
-- review is waiting). Deals and requests that already exist start counting
-- now, from the moment this migration runs.
--   Not started      shopper reminded after 1 day, last reminder after 2,
--                    cancelled after 3
--   Stuck            shopper reminded after 3 days at Sourcing or Checked,
--                    admin told after 7. Not at Shipped.
--   Delivered        client's last reminder on day 2, finishes on day 3
--   No quote taken   client asked "Still want this?" after 14 days, the
--                    request closes 7 days later. Waits while a quote is open.
--
-- Emails: the database writes a job here and calls the website (/api/email)
-- with the job's id only, like phone alerts. Each email has its own key, so
-- it goes once. What can't be sent shows on the admin home page.

-- ------------------------------------------------------------------
-- New details on deals and requests
-- ------------------------------------------------------------------
alter table public.deals
  add column moved_at timestamptz not null default now(), -- last new stage, or carried on after a pause
  add column courier text,
  add column tracking text,
  add column tracking_edits integer not null default 0;

alter table public.requests
  add column kept_at timestamptz not null default now(), -- sent, or "Keep it open" tapped
  add column asked_at timestamptz;                       -- we asked "Still want this?"

create function public.deal_moved()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if new.stage is distinct from old.stage
    or (old.cancel_requested_at is not null and new.cancel_requested_at is null)
    or (old.escalation_done_at is null and new.escalation_done_at is not null) then
    new.moved_at := now();
  end if;
  return new;
end;
$$;
create trigger deals_moved before update on public.deals
  for each row execute function public.deal_moved();

-- a deal nobody has moved for 7 days (the same rule as src/lib/admin.ts)
create function public.is_stuck(d public.deals)
returns boolean
language sql
stable
set search_path = ''
as $$
  select d.status = 'active' and d.stage in ('sourcing', 'checked') and d.moved_at < now() - interval '7 days'
    and d.cancel_requested_at is null and (d.escalated_at is null or d.escalation_done_at is not null);
$$;

-- ------------------------------------------------------------------
-- Emails
-- ------------------------------------------------------------------
create table public.email_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  key text not null unique, -- so the same email never goes twice
  kind text not null,       -- which email (src/lib/emails.ts writes the words)
  side text not null check (side in ('client', 'shopper', 'admin')),
  deal_id uuid references public.deals (id) on delete cascade,
  data jsonb not null default '{}',
  -- skipped: no longer true by the time it could go. handled: admin did it by hand.
  status text not null default 'waiting' check (status in ('waiting', 'sent', 'skipped', 'failed', 'handled')),
  error text,
  calls integer not null default 0, -- how often the website was asked
  called_at timestamptz,
  taken_at timestamptz,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);
create index email_jobs_open_idx on public.email_jobs (status) where status in ('waiting', 'failed');
alter table public.email_jobs enable row level security;
revoke all on public.email_jobs from public, anon, authenticated;

create function public.call_email(p_id uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.email_jobs set calls = calls + 1, called_at = now() where id = p_id;
  perform net.http_post(
    url := 'https://coulditbethis.com/api/email',
    body := jsonb_build_object('id', p_id),
    timeout_milliseconds := 15000
  );
exception when others then
  raise warning 'email not called: %', sqlerrm; -- tried again in 10 minutes
end;
$$;

-- true: a new email. false: this one was already written.
create function public.queue_email(p_user uuid, p_side text, p_kind text, p_key text, p_deal uuid, p_data jsonb)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  insert into public.email_jobs (user_id, side, kind, key, deal_id, data)
  values (p_user, p_side, p_kind, p_key, p_deal, p_data)
  on conflict (key) do nothing
  returning id into v_id;
  if v_id is null then
    return false;
  end if;
  perform public.call_email(v_id);
  return true;
end;
$$;

-- an email about a deal, to its client or shopper. `with` is the other
-- person's name in the app; nobody's address is ever in here.
create function public.queue_deal_email(p_deal uuid, p_side text, p_kind text, p_key text, p_more jsonb default '{}')
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_client text;
  v_shopper text;
begin
  select * into d from public.deals where id = p_deal;
  select left(nullif(btrim(display_name), ''), 40) into v_client from public.profiles where id = d.client_id;
  select left(nullif(btrim(name), ''), 40) into v_shopper from public.shoppers where id = d.shopper_id;
  return public.queue_email(
    case when p_side = 'client' then d.client_id else d.shopper_id end, p_side, p_kind, p_kind || ':' || p_side || ':' || p_key, p_deal,
    jsonb_build_object('item', d.title, 'with',
      case when p_side = 'client' then coalesce(v_shopper, 'Your shopper') else coalesce(v_client, 'Your client') end) || p_more
  );
end;
$$;

-- is it still true? (the shopper may have started in the meantime)
create function public.email_current(j public.email_jobs)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when j.kind = 'request_ask' then exists (
      select 1 from public.requests r
      where r.id::text in (select jsonb_array_elements_text(j.data -> 'ids')) and r.status in ('open', 'quoted') and r.asked_at is not null)
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'cancel_ask', 'arrived_last', 'shipped') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'arrived_last' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'shipped' then d.tracking is not distinct from (j.data ->> 'tracking')
        else d.status = 'active' and d.stage::text = j.data ->> 'stage' and d.cancel_requested_at is null
          and (d.escalated_at is null or d.escalation_done_at is not null)
      end)
    else true
  end;
$$;

-- The website collects an email: who to and what about. Only works with the
-- job's secret id, and not again until the first try has had time to finish.
create function public.take_email(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.email_jobs;
  v_to text;
begin
  select * into j from public.email_jobs
  where id = p_id and status = 'waiting' and (taken_at is null or taken_at < now() - interval '5 minutes')
  for update;
  if j.id is null then
    return null;
  end if;
  if not public.email_current(j) then
    update public.email_jobs set status = 'skipped' where id = j.id;
    return null;
  end if;
  select nullif(u.email, '') into v_to from auth.users u where u.id = j.user_id;
  if v_to is null then
    update public.email_jobs set status = 'failed', error = 'No email address on this account' where id = j.id;
    return null;
  end if;
  update public.email_jobs set taken_at = now() where id = j.id;
  return jsonb_build_object('to', v_to, 'side', j.side, 'kind', j.kind, 'deal', j.deal_id, 'data', j.data);
end;
$$;

-- how it went. p_final: trying again won't help.
create function public.email_result(p_id uuid, p_ok boolean, p_error text default null, p_final boolean default false)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.email_jobs
  set status = case when p_ok then 'sent' when p_final then 'failed' else status end,
      sent_at = case when p_ok then now() end,
      error = case when p_ok then null else left(p_error, 200) end,
      -- a try that failed for certain can be repeated straight away
      taken_at = case when p_ok then taken_at end
  where id = p_id and status = 'waiting' and taken_at is not null;
$$;

-- emails that didn't go yet: again every 10 minutes, for about an hour,
-- then it's the admin's turn
create function public.retry_emails()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  j public.email_jobs;
begin
  for j in
    select * from public.email_jobs
    where status = 'waiting' and (called_at is null or called_at < now() - interval '8 minutes')
    order by created_at limit 20
  loop
    if not public.email_current(j) then
      update public.email_jobs set status = 'skipped' where id = j.id;
    elsif j.calls >= 6 then
      update public.email_jobs
      set status = 'failed',
          error = coalesce(j.error, case when j.taken_at is not null then 'No answer. It may have gone out.' else 'The website didn''t answer. Is the Resend key set?' end)
      where id = j.id;
    else
      perform public.call_email(j.id);
    end if;
  end loop;
  delete from public.email_jobs where status in ('sent', 'skipped', 'handled') and created_at < now() - interval '180 days';
end;
$$;

-- admin: the emails that couldn't go, with the address to send them to
create function public.failed_emails()
returns table (id uuid, side text, kind text, deal_id uuid, data jsonb, error text, created_at timestamptz, name text, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select j.id, j.side, j.kind, j.deal_id, j.data, j.error, j.created_at,
    coalesce(nullif(btrim(p.display_name), ''), 'No name'), u.email::text
  from public.email_jobs j
  join public.profiles p on p.id = j.user_id
  join auth.users u on u.id = j.user_id
  where j.status = 'failed' and public.is_admin()
  order by j.created_at desc limit 100;
$$;

create function public.settle_email(p_id uuid, p_again boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  update public.email_jobs
  set status = case when p_again then 'waiting' else 'handled' end, calls = 0, taken_at = null, error = null
  where id = p_id and status = 'failed';
  if found and p_again then
    perform public.call_email(p_id);
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- Shipping: courier and tracking number
-- ------------------------------------------------------------------
-- (same as before, plus the tracking line and the client's email at Shipped)
create or replace function public.set_deal_stage(p_deal uuid, p_stage public.deal_stage)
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
  if v_deal.cancel_requested_at is not null then
    raise exception 'The client asked to cancel. Agree or decline first.';
  end if;
  if v_deal.escalated_at is not null and v_deal.escalation_done_at is null then
    raise exception 'Our team is reviewing a cancel on this deal. Please wait for our decision.';
  end if;
  if p_stage <= v_deal.stage then
    raise exception 'A deal can only move forward';
  end if;

  update public.deals
    set stage = p_stage,
        delivered_at = case when p_stage = 'delivered' then now() else delivered_at end
    where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The deal is now: ' || initcap(p_stage::text) || '.' ||
    case when p_stage = 'delivered'
      then ' Check your piece, then tap Item arrived to rate and finish. It finishes by itself in 3 days unless a problem is reported.'
      when p_stage = 'shipped' and v_deal.tracking is not null
      then ' ' || v_deal.courier || ', tracking ' || v_deal.tracking || '.'
      else '' end);
  if p_stage = 'shipped' then
    perform public.email_shipped(p_deal);
  end if;
end;
$$;

create function public.email_shipped(p_deal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
begin
  select * into d from public.deals where id = p_deal;
  perform public.queue_deal_email(p_deal, 'client', 'shipped', p_deal || ':' || d.tracking_edits, jsonb_build_object(
    'courier', d.courier, 'tracking', d.tracking, 'updated', d.tracking_edits > 0,
    'city', (select r.ship_to from public.requests r where r.id = d.request_id)));
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the stage itself
end;
$$;

-- the shopper marks it shipped with its tracking, or corrects the tracking
-- (up to 3 times) while it's on its way
create function public.ship_deal(p_deal uuid, p_courier text, p_tracking text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_courier text := regexp_replace(btrim(coalesce(p_courier, '')), '\s+', ' ', 'g');
  v_tracking text := upper(regexp_replace(coalesce(p_tracking, ''), '\s', '', 'g'));
begin
  select * into d from public.deals where id = p_deal for update;
  if not found or (d.shopper_id <> (select auth.uid()) and not public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  if v_courier !~ '^[[:alpha:]][[:alpha:] &''-]{1,29}$' then
    raise exception 'Add the courier''s name, letters only.';
  end if;
  if v_tracking !~ '^[A-Z0-9-]{6,40}$' or v_tracking !~ '\d' then
    raise exception 'Check the tracking number: 6 to 40 letters and numbers.';
  end if;

  if d.stage < 'shipped' then
    update public.deals set courier = v_courier, tracking = v_tracking where id = p_deal;
    perform public.set_deal_stage(p_deal, 'shipped');
    return;
  end if;
  if d.status <> 'active' or d.stage <> 'shipped' then
    raise exception 'Tracking can only be changed while it''s on its way.';
  end if;
  if d.courier is not distinct from v_courier and d.tracking is not distinct from v_tracking then
    return;
  end if;
  if d.tracking_edits >= 3 then
    raise exception 'Tracking was already changed 3 times. Tell your client in the chat.';
  end if;
  update public.deals set courier = v_courier, tracking = v_tracking, tracking_edits = tracking_edits + 1 where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Tracking updated: ' || v_courier || ', ' || v_tracking || '.');
  perform public.email_shipped(p_deal);
end;
$$;

-- ------------------------------------------------------------------
-- Deals that end by themselves: now with an email to both
-- ------------------------------------------------------------------
create function public.email_both(p_deal uuid, p_kind text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.queue_deal_email(p_deal, 'client', p_kind, p_deal::text);
  perform public.queue_deal_email(p_deal, 'shopper', p_kind, p_deal::text);
exception when others then
  raise warning 'email: %', sqlerrm;
end;
$$;

create or replace function public.auto_finish_deals()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal record;
  v_count integer := 0;
begin
  for v_deal in
    select id from public.deals
    where status = 'active'
      and stage = 'delivered'
      and not payout_hold
      and delivered_at < now() - interval '3 days'
    for update skip locked
  loop
    insert into public.messages (deal_id, sender_id, kind, body)
    values (v_deal.id, null, 'system', 'Deal finished automatically 3 days after delivery.');
    update public.deals
      set status = 'completed', end_reason = 'completed', closed_at = now()
      where id = v_deal.id;
    perform public.email_both(v_deal.id, 'finished');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

create or replace function public.auto_cancel_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal record;
  v_count integer := 0;
begin
  for v_deal in
    select id, cancel_request_reason from public.deals
    where status = 'active'
      and cancel_requested_at < now() - interval '24 hours'
    for update skip locked
  loop
    insert into public.messages (deal_id, sender_id, kind, body)
    values (v_deal.id, null, 'system',
      'Deal cancelled: the shopper didn''t answer the cancel request within 24 hours. If it was paid for, the client gets a full refund.');
    update public.deals
      set status = 'cancelled', end_reason = v_deal.cancel_request_reason, closed_at = now(),
          cancel_request_reason = null, cancel_requested_at = null
      where id = v_deal.id;
    perform public.email_both(v_deal.id, 'cancel_unanswered');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- ------------------------------------------------------------------
-- The timers
-- ------------------------------------------------------------------
-- last reminders: a line in the deal chat (which also alerts the person it's
-- for, see push_on_message) and an email. By day where they are, if known.
create function public.last_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
begin
  for d in
    select id, moved_at from public.deals
    where status = 'active' and stage = 'accepted' and moved_at < now() - interval '2 days'
      and cancel_requested_at is null and coalesce(public.is_daytime(shopper_id), true)
  loop
    if public.queue_deal_email(d.id, 'shopper', 'start_last', d.id || ':' || extract(epoch from d.moved_at)::bigint) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: the shopper has about a day to start, or this deal is cancelled.');
    end if;
  end loop;
  for d in
    select id from public.deals
    where status = 'active' and stage = 'delivered' and not payout_hold
      and delivered_at < now() - interval '2 days' and delivered_at > now() - interval '70 hours'
      and coalesce(public.is_daytime(client_id), true)
  loop
    if public.queue_deal_email(d.id, 'client', 'arrived_last', d.id::text) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: tap Item arrived, or report a problem. This deal finishes by itself within a day.');
    end if;
  end loop;
end;
$$;

-- never started: cancelled after 3 days, but only once the last reminder is
-- at least 12 hours old
create function public.cancel_unstarted()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
begin
  for d in
    select x.id from public.deals x
    where x.status = 'active' and x.stage = 'accepted' and x.moved_at < now() - interval '3 days' and x.cancel_requested_at is null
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

-- emails that go with a phone reminder: a cancel request to answer, a deal
-- that stopped moving, and the admin's one after 7 days
create function public.deal_nudges()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d record;
  v_admin uuid;
begin
  for d in
    select x.id, x.cancel_requested_at from public.deals x
    where x.status = 'active' and x.cancel_requested_at < now() - interval '8 hours' and x.cancel_requested_at > now() - interval '23 hours'
  loop
    perform public.queue_deal_email(d.id, 'shopper', 'cancel_ask', d.id || ':' || extract(epoch from d.cancel_requested_at)::bigint);
  end loop;
  for d in
    select x.id, x.stage, x.moved_at from public.deals x join public.alert_times t on t.name = 'stuck' and t.is_on
    where x.status = 'active' and x.stage in ('sourcing', 'checked') and x.moved_at < now() - t.wait
      and x.cancel_requested_at is null and (x.escalated_at is null or x.escalation_done_at is not null)
  loop
    perform public.queue_deal_email(d.id, 'shopper', 'stuck', d.id || ':' || extract(epoch from d.moved_at)::bigint, jsonb_build_object('stage', d.stage));
  end loop;
  for d in
    select x.id, x.stage, x.moved_at, x.title, s.name as shopper, p.display_name as client
    from public.deals x join public.shoppers s on s.id = x.shopper_id join public.profiles p on p.id = x.client_id
    where public.is_stuck(x)
  loop
    for v_admin in select id from public.profiles where role = 'admin' loop
      perform public.queue_email(v_admin, 'admin', 'admin_stuck', 'admin_stuck:' || v_admin || ':' || d.id || ':' || extract(epoch from d.moved_at)::bigint, d.id,
        jsonb_build_object('item', d.title, 'stage', d.stage, 'shopper', left(d.shopper, 40), 'client', left(coalesce(nullif(btrim(d.client), ''), 'No name'), 40)));
    end loop;
  end loop;
end;
$$;

-- requests nobody took a quote on. One email and alert per client, however
-- many requests it's about.
create function public.request_timers()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  c record;
begin
  for c in
    with due as (
      update public.requests r set asked_at = now()
      where r.status in ('open', 'quoted') and r.asked_at is null and r.kept_at < now() - interval '14 days'
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.status = 'pending' and q.expires_at > now())
        and coalesce(public.is_daytime(r.client_id), true)
      returning r.id, r.client_id, r.title, r.created_at
    )
    select client_id, count(*) as n, array_agg(id::text order by created_at) as ids, array_agg(title order by created_at) as items from due group by client_id
  loop
    perform public.queue_push(c.client_id, 'client', 'Still want ' || case when c.n = 1 then 'this?' else 'these?' end,
      left(c.items[1], 80) || case when c.n = 1 then '' else ' and ' || (c.n - 1) || ' more' end || ' · Closes in 7 days unless you keep it open',
      '/orders', 'request-ask', case when c.n = 1 then c.ids[1]::uuid end, 'quotes');
    perform public.queue_email(c.client_id, 'client', 'request_ask', 'request_ask:' || c.ids[1] || ':' || extract(epoch from now())::bigint, null,
      jsonb_build_object('ids', to_jsonb(c.ids), 'items', to_jsonb(c.items)));
  end loop;
  for c in
    with due as (
      update public.requests r set status = 'closed'
      where r.status in ('open', 'quoted') and r.asked_at < now() - interval '7 days'
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.status = 'pending' and q.expires_at > now())
        and coalesce(public.is_daytime(r.client_id), true)
      returning r.id, r.client_id, r.title, r.created_at
    ), old_quotes as (
      update public.quotes q set status = 'declined' from due where q.request_id = due.id and q.status in ('pending', 'expired')
    )
    select client_id, count(*) as n, array_agg(id::text order by created_at) as ids, array_agg(title order by created_at) as items from due group by client_id
  loop
    perform public.queue_push(c.client_id, 'client', case when c.n = 1 then 'Request closed' else c.n || ' requests closed' end,
      left(c.items[1], 80) || case when c.n = 1 then '' else ' and ' || (c.n - 1) || ' more' end || ' · Ask again any time',
      '/orders', 'request-ask', case when c.n = 1 then c.ids[1]::uuid end, 'quotes');
    perform public.queue_email(c.client_id, 'client', 'request_closed', 'request_closed:' || c.ids[1], null,
      jsonb_build_object('ids', to_jsonb(c.ids), 'items', to_jsonb(c.items)));
  end loop;
end;
$$;

-- the client taps "Keep it open"
create function public.keep_request(p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.requests set kept_at = now(), asked_at = null
  where id = p_request and client_id = (select auth.uid()) and status in ('open', 'quoted');
  if not found then
    raise exception 'This request is already closed.';
  end if;
end;
$$;

-- each part on its own, so one problem can't stop the others
create function public.run_deal_timers()
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  begin perform public.last_reminders(); exception when others then raise warning 'last_reminders: %', sqlerrm; end;
  begin perform public.cancel_unstarted(); exception when others then raise warning 'cancel_unstarted: %', sqlerrm; end;
  begin perform public.deal_nudges(); exception when others then raise warning 'deal_nudges: %', sqlerrm; end;
  begin perform public.request_timers(); exception when others then raise warning 'request_timers: %', sqlerrm; end;
  begin perform public.retry_emails(); exception when others then raise warning 'retry_emails: %', sqlerrm; end;
end;
$$;

-- ------------------------------------------------------------------
-- Phone alerts: the not started reminder comes sooner, plus one for stuck
-- ------------------------------------------------------------------
update public.alert_times set wait = '1 day', about = 'Shopper: an accepted deal that never moved to Sourcing (last reminder after 2 days, cancelled after 3)' where name = 'start';
update public.alert_times set about = 'Client: delivered but not finished, this long after Delivered (last reminder after 2 days, finishes after 3)' where name = 'arrived';
insert into public.alert_times (name, wait, about) values
  ('stuck', '3 days', 'Shopper: a deal that hasn''t moved on from Sourcing or Checked (admin is told after 7 days)');

-- (as in the reminders migration, plus stuck, and start counts from moved_at)
create or replace function public.due_reminders()
returns table (user_id uuid, side text, setting text, kind text, key text, title text, body text, path text, tag text, request_id uuid, face text)
language sql
stable
security definer
set search_path = ''
as $$
  with t as (select name, wait from public.alert_times where is_on),
  d as (
    select d.*, left(d.title, 80) as item, left(s.name, 40) as shopper, s.photo_url,
      coalesce(left(nullif(trim(p.display_name), ''), 40), 'Your client') as client, p.avatar_url
    from public.deals d
    join public.shoppers s on s.id = d.shopper_id
    join public.profiles p on p.id = d.client_id
    where d.status = 'active' and (d.escalated_at is null or d.escalation_done_at is not null)
  )
  select r.user_id, 'client', 'quotes', 'draft', 'draft:' || r.saved_at, 'Finish your request?', r.piece || ' · Send it to get quotes',
    '/request?left=1', 'draft', null::uuid, null::text
  from public.request_drafts r, t
  where t.name = 'draft' and r.saved_at < now() - t.wait and r.saved_at > now() - interval '24 hours'
  union all
  select r.client_id, 'client', 'quotes', 'quote', 'quote:' || q.id || q.expires_at, left(s.name, 40) || '''s quote ends soon',
    left(r.title, 80) || ' · Less than a day left', '/orders', 'request-' || r.id, r.id, s.photo_url
  from t, public.quotes q
  join public.requests r on r.id = q.request_id
  join public.shoppers s on s.id = q.shopper_id
  where t.name = 'quote' and q.status = 'pending' and r.status in ('open', 'quoted')
    and q.expires_at < now() + t.wait and q.expires_at > now() + interval '1 hour'
  union all
  select d.client_id, 'client', 'quotes', 'arrived', 'arrived:' || d.id, 'Did it arrive?',
    d.item || ' · Tap Item arrived, or report a problem', '/chats/' || d.id, 'order-' || d.id, d.request_id, d.photo_url
  from d, t
  where t.name = 'arrived' and d.stage = 'delivered' and not d.payout_hold and d.delivered_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'cancel', 'cancel:' || d.id || d.cancel_requested_at, d.client || ' asked to cancel',
    d.item || ' · Answer, or it cancels by itself', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'cancel' and d.cancel_requested_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'start', 'start:' || d.id, 'Started on it yet?',
    d.item || ' · ' || d.client || ' is waiting. Move it to Sourcing', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'start' and d.stage = 'accepted' and d.cancel_requested_at is null and d.moved_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'stuck', 'stuck:' || d.id || extract(epoch from d.moved_at)::bigint, 'Any update?',
    d.item || ' · ' || d.client || ' is waiting. Move it on, or send a message', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'stuck' and d.stage in ('sourcing', 'checked') and d.cancel_requested_at is null and d.moved_at < now() - t.wait
  union all
  -- the newest message from the other person, not opened
  select x.reader, x.side, case when x.side = 'client' then 'messages' else 'deals' end, 'chat', 'chat:' || d.id || ':' || m.id,
    x.sender || ' is waiting for you', case when x.side = 'client' then 'Your shopper · ' else 'Your client · ' end || d.item,
    x.base || d.id, 'chat-' || d.id, d.request_id, x.face
  from t, d
  cross join lateral (values
    (d.client_id, 'client', d.shopper, '/chats/', d.photo_url),
    (d.shopper_id, 'shopper', d.client, '/shopper/chats/', d.avatar_url)
  ) as x (reader, side, sender, base, face)
  cross join lateral (
    select m.id, m.created_at from public.messages m
    where m.deal_id = d.id and m.kind = 'user' and m.sender_id is distinct from x.reader
    order by m.id desc limit 1
  ) m
  left join public.deal_reads o on o.deal_id = d.id and o.user_id = x.reader
  where t.name = 'chat' and m.created_at < now() - t.wait and m.created_at > coalesce(o.read_at, '-infinity'::timestamptz);
$$;

create or replace function public.send_reminders()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_due record;
begin
  delete from public.request_drafts where saved_at < now() - interval '24 hours';
  delete from public.push_log where sent_at < now() - interval '60 days';

  for v_due in
    with due as (
      select r.* from public.due_reminders() r
      where not exists (select 1 from public.push_log l where l.user_id = r.user_id and l.key = r.key)
        and public.wants_push(r.user_id, r.side, r.setting)
        and public.is_daytime(r.user_id)
    ), sent as (
      insert into public.push_log (user_id, key) select due.user_id, due.key from due
      on conflict do nothing returning push_log.user_id, push_log.key
    )
    select due.user_id, due.side, due.setting, due.kind, count(*) as n, min(due.title) as title, min(due.body) as body,
      min(due.path) as path, min(due.tag) as tag, (array_agg(due.request_id))[1] as request_id, min(due.face) as face
    from due join sent on sent.user_id = due.user_id and sent.key = due.key
    group by due.user_id, due.side, due.setting, due.kind
  loop
    if v_due.n = 1 then
      perform public.queue_push(v_due.user_id, v_due.side, v_due.title, v_due.body, v_due.path, v_due.tag, v_due.request_id, v_due.setting, v_due.face);
    else
      perform public.queue_push(v_due.user_id, v_due.side,
        v_due.n || case v_due.kind when 'quote' then ' quotes end soon' when 'arrived' then ' orders to check'
          when 'cancel' then ' cancel requests to answer' when 'start' then ' deals to start'
          when 'stuck' then ' deals need an update' else ' chats waiting for you' end,
        case v_due.kind when 'quote' then 'Less than a day left to accept' when 'arrived' then 'Tap Item arrived, or report a problem'
          when 'cancel' then 'Answer, or they cancel by themselves' when 'start' then 'Move them to Sourcing when you start'
          when 'stuck' then 'Move them on, or message your clients'
          else 'Open them to answer' end,
        case when v_due.side = 'client' then '/orders' else '/shopper/deals' end, 'waiting-' || v_due.kind, null, v_due.setting);
    end if;
  end loop;

  perform public.push_open_requests(); -- the ones that waited to go as one, or for the morning
  perform public.push_drops();
end;
$$;

-- (as in alert_names, plus last reminders and new tracking, which alert one person only)
create or replace function public.push_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_by uuid := coalesce(new.sender_id, auth.uid());
  v_chat boolean := new.kind = 'user';
  v_item text;
  v_shopper text;
  v_shopper_face text;
  v_client text;
  v_client_face text;
  v_title text;
  v_body text; -- for the client
  v_tag text;
  v_only text := ''; -- the one side this is for, if it is
begin
  -- the reminder about contact details comes with a message that already alerts
  if not v_chat and new.body like 'Keep chats and payments in the app%' then
    return null;
  end if;
  select * into v_deal from public.deals where id = new.deal_id;
  select left(s.name, 40), s.photo_url into v_shopper, v_shopper_face from public.shoppers s where s.id = v_deal.shopper_id;
  select left(nullif(trim(p.display_name), ''), 40), p.avatar_url into v_client, v_client_face from public.profiles p where p.id = v_deal.client_id;
  v_shopper := coalesce(v_shopper, 'Your shopper');
  v_client := coalesce(v_client, 'Your client');
  v_item := left(v_deal.title, 80);
  v_tag := case when v_chat then 'chat-' else 'order-' end || v_deal.id;
  v_title := case when new.body like 'The deal is now:%' then initcap(v_deal.stage::text)
                  when new.body like 'Deal finished%' then 'Deal finished'
                  when new.body like 'Deal cancelled%' then 'Deal cancelled'
                  when new.body like 'Tracking updated%' then 'Tracking updated'
                  when new.body like 'Last reminder%' then case when v_deal.stage = 'accepted' then 'Last day to start' else 'Last day to check it' end
                  else 'Deal update' end;
  if not v_chat and new.body like 'Last reminder%' then
    v_only := case when v_deal.stage = 'accepted' then 'shopper' else 'client' end;
  end if;

  if v_deal.client_id is distinct from v_by and v_only <> 'shopper' then
    v_body := v_item || ' · with ' || v_shopper;
    if not v_chat and new.body like 'The deal is now:%' then
      v_body := v_item || case v_deal.stage::text
        when 'sourcing' then ' · ' || v_shopper || ' is getting it. Next: checked'
        when 'checked' then ' · Checked by ' || v_shopper || '. Next: shipped'
        when 'shipped' then ' · On its way from ' || v_shopper || '. Next: delivered'
        when 'delivered' then ' · Check it, then tap Item arrived'
        else '' end;
    elsif v_only = 'client' then
      v_body := v_item || ' · Tap Item arrived, or report a problem';
    end if;
    perform public.queue_push(v_deal.client_id, 'client',
      case when v_chat then v_shopper || ' sent a message' else v_title end,
      case when v_chat then 'Your shopper · ' || v_item else v_body end,
      '/chats/' || v_deal.id, v_tag, v_deal.request_id, case when v_chat then 'messages' else 'quotes' end, v_shopper_face);
  end if;

  if v_deal.shopper_id is distinct from v_by and v_only <> 'client' then
    perform public.queue_push(v_deal.shopper_id, 'shopper',
      case when v_chat then v_client || ' sent a message'
           when new.body like 'Quote accepted%' then v_client || ' accepted your quote'
           else v_title end,
      case when v_chat then 'Your client · ' || v_item
           when new.body like 'Quote accepted%' then v_item
           when v_only = 'shopper' then v_item || ' · Move it to Sourcing, or it''s cancelled'
           else v_item || ' · with ' || v_client end,
      '/shopper/chats/' || v_deal.id, v_tag, v_deal.request_id, 'deals', v_client_face);
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;

-- ------------------------------------------------------------------
-- Red numbers: "Still want this?" for clients; stuck deals and emails that
-- couldn't go for admins
-- ------------------------------------------------------------------
create or replace function public.push_badge(p_user uuid, p_side text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (public.unread_deals(p_user, p_side = 'shopper') + case when p_side = 'shopper' then
    (select count(*) from public.requests r
      where r.status in ('open', 'quoted') and r.shopper_id = p_user and r.client_id <> p_user
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = p_user))
  else
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = p_user and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = p_user and r.status in ('open', 'quoted') and r.asked_at is not null)
  end)::integer;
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
    + (select count(*) from public.requests r where r.client_id = v_me and r.status in ('open', 'quoted') and r.asked_at is not null)
    + public.unread_deals(v_me, false)
  );

  -- shopper side
  if exists (select 1 from public.shoppers s where s.id = v_me and not s.suspended and not s.quoting_paused) then
    v_out := v_out || jsonb_build_object(
      'requests',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.client_id <> v_me
          and (r.shopper_id is null or r.shopper_id = v_me)
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me)),
      'deals', public.unread_deals(v_me, true),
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
      'accounts',
      (select count(*) from public.shoppers where not vetted and vetting_applied_at is not null),
      'stuck', (select count(*) from public.deals d where public.is_stuck(d)),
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
  public.deal_moved(), public.is_stuck(public.deals), public.call_email(uuid), public.queue_email(uuid, text, text, text, uuid, jsonb),
  public.queue_deal_email(uuid, text, text, text, jsonb), public.email_current(public.email_jobs), public.take_email(uuid),
  public.email_result(uuid, boolean, text, boolean), public.retry_emails(), public.failed_emails(), public.settle_email(uuid, boolean),
  public.email_shipped(uuid), public.ship_deal(uuid, text, text), public.email_both(uuid, text), public.last_reminders(),
  public.cancel_unstarted(), public.deal_nudges(), public.request_timers(), public.keep_request(uuid), public.run_deal_timers()
  from public, anon, authenticated;
grant execute on function
  public.ship_deal(uuid, text, text), public.keep_request(uuid), public.failed_emails(), public.settle_email(uuid, boolean)
  to authenticated;
-- the website calls these two; they only work with a job's secret id
grant execute on function public.take_email(uuid), public.email_result(uuid, boolean, text, boolean) to anon;

select cron.schedule('deal-timers', '5-55/10 * * * *', 'select public.run_deal_timers()');
