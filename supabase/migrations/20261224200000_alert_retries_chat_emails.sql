-- Phone alerts try again when they don't get through, and the emails about
-- unanswered messages change:
-- - Message our team: only our team gets an email, for what nobody answered.
-- - Deal chat: a client or shopper gets one for messages they haven't opened.

-- ------------------------------------------------------------------
-- Phone alerts: a call to the website can fail on the way, or Apple or Google
-- can be busy. Until now that alert was lost.
-- ------------------------------------------------------------------
alter table public.push_jobs
  add column calls integer not null default 1, -- how often the website was asked
  add column left_to text[]; -- only these phones are left (null: all of them)

-- (same as in the alert_names migration, plus left_to)
create or replace function public.take_push(p_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_job public.push_jobs;
begin
  update public.push_jobs set taken_at = now()
  where id = p_id and taken_at is null and created_at > now() - interval '10 minutes'
  returning * into v_job;
  if v_job.id is null then
    return null;
  end if;
  return jsonb_build_object(
    'side', v_job.side, 'title', v_job.title, 'body', v_job.body, 'path', v_job.path, 'tag', v_job.tag,
    'photo', v_job.photo, 'face', v_job.face,
    'badge', public.push_badge(v_job.user_id, v_job.side),
    'phones', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'keys', jsonb_build_object('p256dh', p.p256dh, 'auth', p.auth)))
      from public.push_phones p
      where p.user_id = v_job.user_id and v_job.side = any (p.sides)
        and (v_job.left_to is null or p.endpoint = any (v_job.left_to))
        and exists (select 1 from auth.sessions s where s.user_id = p.user_id)
    ), '[]'::jsonb)
  );
end;
$$;

-- (same as in the team_chat migration, plus the check on the sign in)
create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text, p_side text, p_tz text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_tz text := left(p_tz, 60);
  v_session text := nullif(current_setting('request.jwt.claims', true), '')::jsonb ->> 'session_id';
begin
  -- signed out from another device, but this app hasn't noticed yet: it would
  -- say alerts are on, and nothing would ever arrive (see take_push)
  if v_session is not null and not exists (select 1 from auth.sessions where id::text = v_session) then
    raise exception 'Signed out' using errcode = 'P0401';
  end if;
  if v_me is null or p_side is null or not (p_side in ('client', 'shopper') or (p_side = 'own' and public.is_admin()))
    or char_length(p_endpoint) > 1000 or char_length(p_p256dh) > 200 or char_length(p_auth) > 100
    or p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  then
    raise exception 'That phone can''t be added.';
  end if;
  begin
    perform now() at time zone v_tz;
  exception when others then
    v_tz := null; -- not a time zone we know
  end;
  insert into public.push_phones as p (endpoint, user_id, p256dh, auth, sides, tz)
  values (p_endpoint, v_me, p_p256dh, p_auth, array[p_side], v_tz)
  on conflict (endpoint) do update set
    user_id = v_me,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    -- someone else signed in on this phone: start again with their side only
    sides = case when p.user_id <> v_me then array[p_side]
                 when p_side = any (p.sides) then p.sides
                 else p.sides || p_side end,
    tz = coalesce(excluded.tz, p.tz),
    seen_at = now();
  -- the 10 phones used last
  delete from public.push_phones where endpoint in (
    select endpoint from public.push_phones where user_id = v_me order by seen_at desc offset 10
  );
end;
$$;

-- the website couldn't reach these phones just now: leave them for the next try
create function public.push_later(p_id uuid, p_endpoints text[])
returns void
language sql
security definer
set search_path = ''
as $$
  update public.push_jobs set taken_at = null, left_to = p_endpoints
  where id = p_id and taken_at is not null and cardinality(p_endpoints) > 0;
$$;

-- every 30 seconds: the ones the website hasn't collected, up to 5 more times.
-- take_push gives each one out once, so nobody gets it twice.
create function public.retry_push()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  for v_id in
    update public.push_jobs set calls = calls + 1
    where taken_at is null and calls <= 5 and created_at between now() - interval '9 minutes' and now() - interval '12 seconds'
    returning id
  loop
    perform net.http_post(
      url := 'https://coulditbethis.com/api/push',
      body := jsonb_build_object('id', v_id),
      timeout_milliseconds := 10000
    );
  end loop;
end;
$$;

-- ------------------------------------------------------------------
-- Message our team: what nobody answered
-- ------------------------------------------------------------------
-- chats waiting for us, opened or not. A reply or Done takes them off.
create function public.team_waiting()
returns table (chat_id uuid, user_id uuid, side text, last_id bigint, waiting_since timestamptz, deal_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.user_id, c.side, max(m.id), c.waiting_since,
    (array_agg(m.deal_id order by m.id desc) filter (where m.deal_id is not null))[1]
  from public.support_chats c join public.support_messages m on m.chat_id = c.id
  where c.waiting_since is not null and not m.from_team and m.kind = 'user' and m.created_at >= c.waiting_since
  group by c.id;
$$;

-- every 10 minutes: one email that lists everything. First when something new
-- has waited an hour (at most one an hour), then once a day while it waits.
create or replace function public.team_chat_emails()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_last public.email_jobs;
  v_admin uuid;
  v_upto bigint;
  v_count integer;
  v_items jsonb;
begin
  select * into v_last from public.email_jobs where kind = 'team_unread' order by created_at desc limit 1;
  if v_last.created_at > now() - interval '1 hour' then
    return;
  end if;
  if not exists (
    select 1 from public.team_waiting() w
    where w.waiting_since < now() - interval '1 hour'
      and (v_last.id is null or w.last_id > coalesce((v_last.data ->> 'upto')::bigint, 0) or v_last.created_at < now() - interval '1 day')
  ) then
    return;
  end if;
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1; -- only to hang the job on
  if v_admin is null then
    return;
  end if;
  -- `upto`: the newest message this email knows about
  select max(x.last_id), max(x.n), jsonb_agg(x.line order by x.place) filter (where x.place <= 8)
  into v_upto, v_count, v_items
  from (
    select w.last_id, count(*) over () as n, row_number() over (order by w.waiting_since) as place,
      coalesce(left(nullif(btrim(case when w.side = 'shopper' then s.name else p.display_name end), ''), 30), 'No name')
        || ' (' || w.side || ')' || coalesce(', ' || left(d.title, 35), '') as line
    from public.team_waiting() w
    join public.profiles p on p.id = w.user_id
    left join public.shoppers s on s.id = w.user_id
    left join public.deals d on d.id = w.deal_id
  ) x;
  v_upto := greatest(v_upto, coalesce((v_last.data ->> 'upto')::bigint, 0));
  perform public.queue_email(v_admin, 'admin', 'team_unread', 'team_unread:' || v_upto || ':' || extract(epoch from now())::bigint, null,
    jsonb_build_object('upto', v_upto, 'count', v_count, 'items', v_items));
end;
$$;

-- ------------------------------------------------------------------
-- Deal chat: messages the other person hasn't opened
-- ------------------------------------------------------------------
insert into public.alert_times (name, wait, about)
values ('chat_email', '3 hours', 'Both: an email about a deal chat message not opened, at most one a day for each deal');

-- not for ended or paused deals. Off for who switched messages off in Profile.
create function public.unread_chats()
returns table (user_id uuid, side text, deal_id uuid, item text, sender text, first_at timestamptz, last_id bigint)
language sql
stable
security definer
set search_path = ''
as $$
  select x.reader, x.side, d.id, left(d.title, 80), x.sender, min(m.created_at), max(m.id)
  from public.deals d
  join public.shoppers s on s.id = d.shopper_id
  join public.profiles p on p.id = d.client_id
  cross join lateral (values
    (d.client_id, 'client', coalesce(left(nullif(btrim(s.name), ''), 40), 'Your shopper')),
    (d.shopper_id, 'shopper', coalesce(left(nullif(btrim(p.display_name), ''), 40), 'Your client'))
  ) as x (reader, side, sender)
  left join public.deal_reads o on o.deal_id = d.id and o.user_id = x.reader
  left join public.notify_settings n on n.user_id = x.reader
  join public.messages m on m.deal_id = d.id and m.kind = 'user' and m.sender_id is distinct from x.reader
    and m.created_at > coalesce(o.read_at, '-infinity'::timestamptz)
  where d.status = 'active' and not d.payout_hold and d.cancel_requested_at is null
    and (d.escalated_at is null or d.escalation_done_at is not null)
    and coalesce(case when x.side = 'client' then n.messages else n.deals end, true)
  group by x.reader, x.side, d.id, d.title, x.sender;
$$;

-- every 10 minutes: one email for each person, with all their chats that are
-- due. The same messages never come up twice.
create function public.chat_emails()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_wait interval;
  v record;
begin
  select wait into v_wait from public.alert_times where name = 'chat_email' and is_on;
  if v_wait is null then
    return;
  end if;
  for v in
    select u.user_id, u.side, count(*) as n, max(u.last_id) as last_id, (array_agg(u.deal_id order by u.first_at))[1] as deal,
      (array_agg(u.item order by u.first_at))[1] as item, (array_agg(u.sender order by u.first_at))[1] as sender,
      jsonb_agg(u.deal_id) as deals, jsonb_agg(left(u.item, 50) || ', ' || u.sender order by u.first_at) as items
    from public.unread_chats() u
    where u.first_at < now() - v_wait
      and (u.side = 'shopper' or coalesce(public.is_daytime(u.user_id), true)) -- like the other reminders
      and not exists (
        select 1 from public.email_jobs j
        where j.kind = 'chat_unread' and j.user_id = u.user_id and j.side = u.side and j.data -> 'deals' ? u.deal_id::text
          and (j.created_at > now() - interval '1 day' or (j.data ->> 'upto')::bigint >= u.last_id)
      )
    group by u.user_id, u.side
  loop
    -- Resend sends 100 a day for free: the rest is for orders and sign in
    exit when (select count(*) from public.email_jobs where created_at > now() - interval '1 day' and status in ('sent', 'waiting')) >= 60;
    perform public.queue_email(v.user_id, v.side, 'chat_unread', 'chat_unread:' || v.side || ':' || v.user_id || ':' || v.last_id,
      case when v.n = 1 then v.deal end,
      jsonb_build_object('item', v.item, 'with', v.sender, 'count', v.n, 'deals', v.deals, 'items', v.items, 'upto', v.last_id));
  end loop;
end;
$$;

-- (same as in the team_chat migration, with the changes above)
create or replace function public.email_current(j public.email_jobs)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when j.kind = 'team_reply' then false -- no longer sent
    when j.kind = 'team_unread' then exists (select 1 from public.team_waiting())
    when j.kind = 'chat_unread' then exists (
      select 1 from public.unread_chats() u where u.user_id = j.user_id and u.side = j.side and j.data -> 'deals' ? u.deal_id::text)
    when j.kind = 'request_ask' then exists (
      select 1 from public.requests r
      where r.id::text in (select jsonb_array_elements_text(j.data -> 'ids')) and r.status in ('open', 'quoted') and r.asked_at is not null)
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'cancel_ask', 'arrived_last', 'delivered', 'shipped') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'arrived_last' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'delivered' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'shipped' then d.tracking is not distinct from (j.data ->> 'tracking')
        else d.status = 'active' and d.stage::text = j.data ->> 'stage' and d.cancel_requested_at is null
          and (d.escalated_at is null or d.escalation_done_at is not null)
      end)
    else true
  end;
$$;
drop function public.team_unread();

-- ------------------------------------------------------------------
-- Access
-- ------------------------------------------------------------------
revoke execute on function
  public.push_later(uuid, text[]), public.retry_push(), public.team_waiting(), public.unread_chats(), public.chat_emails()
  from public, anon, authenticated;
-- the website calls this one; it only works with a job's secret id
grant execute on function public.push_later(uuid, text[]) to anon;

select cron.schedule('push-again', '30 seconds', 'select public.retry_push()');
select cron.schedule('chat-emails', '3-53/10 * * * *', 'select public.chat_emails()');
-- the record of every run would fill the free database over time
select cron.schedule('forget-runs', '20 0 * * *', $$delete from cron.job_run_details where end_time < now() - interval '3 days'$$);
