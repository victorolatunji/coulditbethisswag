-- Chat with our team (HEIS, 24 Dec 2026), for clients and for shoppers.
--
-- One ongoing chat for each person on each side, so someone who is both has
-- two. A message can say which deal it's about. Only that person and admins
-- can read it. Nothing here goes through the deal chat's contact guard: people
-- may give our team a phone number or a link.
--   Waiting   the person wrote last and our team hasn't answered (or tapped
--             Done). That's the number in admin, and the order of the list.
--   Unread    ids, so two messages in the same second can't be mixed up.
-- Report a problem works as before; it also leaves a line in this chat.
-- A reply (or a message to us) still unread after an hour goes by email.

-- ------------------------------------------------------------------
-- Tables
-- ------------------------------------------------------------------
create table public.support_chats (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  side text not null check (side in ('client', 'shopper')),
  waiting_since timestamptz, -- null: answered, or done
  last_at timestamptz not null default now(),
  read_id bigint not null default 0, -- the last message the person has seen
  team_read_id bigint not null default 0,
  created_at timestamptz not null default now(),
  unique (user_id, side)
);
create index support_chats_waiting_idx on public.support_chats (waiting_since) where waiting_since is not null;

create table public.support_messages (
  id bigint generated always as identity primary key,
  chat_id uuid not null references public.support_chats (id) on delete cascade,
  from_team boolean not null default false,
  kind text not null default 'user' check (kind in ('user', 'system')),
  deal_id uuid references public.deals (id) on delete set null, -- what it's about
  topic text check (char_length(topic) <= 80), -- the question they started from
  body text not null default '' check (char_length(body) <= 2000),
  photos text[] not null default '{}' check (cardinality(photos) <= 5),
  created_at timestamptz not null default now(),
  check (body <> '' or cardinality(photos) > 0)
);
create index support_messages_chat_idx on public.support_messages (chat_id, id);

alter table public.support_chats enable row level security;
alter table public.support_messages enable row level security;
revoke all on public.support_chats, public.support_messages from public, anon, authenticated;
grant select on public.support_chats, public.support_messages to authenticated;

create function public.is_my_support_chat(p_chat uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.support_chats where id = p_chat and user_id = (select auth.uid()));
$$;

create policy "support chats: own, admin" on public.support_chats
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "support messages: own, admin" on public.support_messages
  for select to authenticated using (public.is_my_support_chat(chat_id) or public.is_admin());

-- ------------------------------------------------------------------
-- Photos: private, in a folder named after the person. 40 a day each.
-- ------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('support-photos', 'support-photos', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;

create function public.can_add_support_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.is_admin() or (
    split_part(p_name, '/', 1) = (select auth.uid())::text
    and (select count(*) from storage.objects o
      where o.bucket_id = 'support-photos' and o.name like (select auth.uid())::text || '/%' and o.created_at > now() - interval '1 day') < 40
  );
$$;

create policy "support photos: add" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'support-photos' and public.can_add_support_photo(name));
create policy "support photos: own, admin see" on storage.objects
  for select to authenticated
  using (bucket_id = 'support-photos' and (split_part(name, '/', 1) = (select auth.uid())::text or public.is_admin()));

-- the photos a message may carry: really uploaded, in that person's folder
create function public.check_support_photos(p_user uuid, p_photos text[])
returns text[]
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_photos text[] := coalesce(p_photos, '{}');
begin
  if cardinality(v_photos) > 5 then
    raise exception 'Up to 5 photos.';
  end if;
  if exists (
    select 1 from unnest(v_photos) p
    where p is null or split_part(p, '/', 1) <> p_user::text
      or not exists (select 1 from storage.objects o where o.bucket_id = 'support-photos' and o.name = p)
  ) then
    raise exception 'A photo didn''t upload. Try again.';
  end if;
  return v_photos;
end;
$$;

-- ------------------------------------------------------------------
-- Writing
-- ------------------------------------------------------------------
-- the person writes to our team (a paused or suspended shopper can too)
create function public.team_send(p_side text, p_body text, p_deal uuid default null, p_topic text default null, p_photos text[] default '{}')
returns public.support_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_photos text[];
  v_chat uuid;
  v_out public.support_messages;
  v_name text;
  v_face text;
  v_deal text;
  v_admin uuid;
begin
  if v_me is null then
    raise exception 'Sign in first.';
  end if;
  if p_side is null or p_side not in ('client', 'shopper')
    or (p_side = 'shopper' and not exists (select 1 from public.shoppers where id = v_me)) then
    raise exception 'Not allowed';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'That message is too long.';
  end if;
  v_photos := public.check_support_photos(v_me, p_photos);
  if v_body = '' and cardinality(v_photos) = 0 then
    raise exception 'Write a message first.';
  end if;
  if p_deal is not null then
    select left(d.title, 80) into v_deal from public.deals d
    where d.id = p_deal and v_me = case when p_side = 'client' then d.client_id else d.shopper_id end;
    if v_deal is null then
      raise exception 'That deal isn''t yours.';
    end if;
  end if;

  insert into public.support_chats (user_id, side) values (v_me, p_side) on conflict (user_id, side) do nothing;
  select id into v_chat from public.support_chats where user_id = v_me and side = p_side for update;
  if (select count(*) from public.support_messages where chat_id = v_chat and not from_team and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'That''s a lot of messages. Try again in a few minutes.';
  end if;

  insert into public.support_messages (chat_id, deal_id, topic, body, photos)
  values (v_chat, p_deal, nullif(left(btrim(coalesce(p_topic, '')), 80), ''), v_body, v_photos)
  returning * into v_out;
  update public.support_chats set waiting_since = coalesce(waiting_since, now()), last_at = now(), read_id = v_out.id where id = v_chat;

  -- our team's phones. What was written stays in the app.
  begin
    if p_side = 'shopper' then
      select left(s.name, 40), s.photo_url into v_name, v_face from public.shoppers s where s.id = v_me;
    else
      select left(nullif(btrim(p.display_name), ''), 40), p.avatar_url into v_name, v_face from public.profiles p where p.id = v_me;
    end if;
    for v_admin in select id from public.profiles where role = 'admin' loop
      perform public.queue_push(v_admin, 'own', coalesce(v_name, 'Someone') || ' sent a message',
        initcap(p_side) || coalesce(' · ' || v_deal, ''), '/admin/messages/' || v_chat, 'team-' || v_chat, null, 'team', v_face);
    end loop;
  exception when others then
    raise warning 'push: %', sqlerrm; -- never stop the message itself
  end;
  return v_out;
end;
$$;

-- our team answers
create function public.team_reply(p_chat uuid, p_body text, p_photos text[] default '{}')
returns public.support_messages
language plpgsql
security definer
set search_path = ''
as $$
declare
  c public.support_chats;
  v_body text := btrim(coalesce(p_body, ''));
  v_photos text[];
  v_out public.support_messages;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into c from public.support_chats where id = p_chat for update;
  if not found then
    raise exception 'This chat is gone.';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'That message is too long.';
  end if;
  v_photos := public.check_support_photos(c.user_id, p_photos);
  if v_body = '' and cardinality(v_photos) = 0 then
    raise exception 'Write a message first.';
  end if;
  insert into public.support_messages (chat_id, from_team, body, photos) values (c.id, true, v_body, v_photos) returning * into v_out;
  update public.support_chats set waiting_since = null, last_at = now(), team_read_id = v_out.id where id = c.id;
  perform public.queue_push(c.user_id, c.side, 'CouldItBeThis replied', 'Open your chat with our team',
    case when c.side = 'shopper' then '/shopper/profile?team' else '/me?team' end, 'team-' || c.side, null, 'team');
  return v_out;
end;
$$;

-- the person opened the chat
create function public.team_read(p_side text)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.support_chats c
  set read_id = greatest(c.read_id, coalesce((select max(m.id) from public.support_messages m where m.chat_id = c.id), 0))
  where c.user_id = auth.uid() and c.side = p_side;
$$;

-- our team opened it. p_done: nothing to answer, take it off the waiting list.
create function public.team_seen(p_chat uuid, p_done boolean default false)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  update public.support_chats c
  set team_read_id = greatest(c.team_read_id, coalesce((select max(m.id) from public.support_messages m where m.chat_id = c.id), 0)),
      waiting_since = case when p_done then null else c.waiting_since end
  where c.id = p_chat;
end;
$$;

-- a reported problem leaves a line in the client's chat with us. It doesn't
-- count as waiting: Reports already has it.
create function public.note_report()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_chat uuid;
begin
  insert into public.support_chats (user_id, side) values (new.client_id, 'client') on conflict (user_id, side) do nothing;
  select id into v_chat from public.support_chats where user_id = new.client_id and side = 'client';
  insert into public.support_messages (chat_id, kind, deal_id, body)
  values (v_chat, 'system', new.deal_id, 'Problem reported: ' || public.reason_label(new.kind) || '. The deal is on hold until our team decides.');
  update public.support_chats set last_at = now() where id = v_chat;
  return null;
exception when others then
  raise warning 'team chat: %', sqlerrm; -- never stop the report itself
  return null;
end;
$$;
create trigger reports_note after insert on public.deal_reports
  for each row execute function public.note_report();

-- ------------------------------------------------------------------
-- Red numbers
-- ------------------------------------------------------------------
create function public.unread_team(p_user uuid, p_side text)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.support_messages m join public.support_chats c on c.id = m.chat_id
  where c.user_id = p_user and c.side = p_side and m.from_team and m.id > c.read_id;
$$;

-- what waits for our team (was inside badge_counts), plus chats to answer
create function public.team_counts()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object(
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
    'emails', (select count(*) from public.email_jobs where status = 'failed'),
    'support', (select count(*) from public.support_chats where waiting_since is not null)
  );
$$;

-- (same as in the shopper_applications migration, plus team and team_shop)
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
    + public.unread_deals(v_me, false),
    'team', public.unread_team(v_me, 'client')
  );

  -- shopper side: deals still running stay on the Deals menu until they end
  if exists (select 1 from public.shoppers s where s.id = v_me) then
    v_out := v_out || jsonb_build_object(
      'live', (select count(*) from public.deals d where d.shopper_id = v_me and d.status = 'active'),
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

  if public.is_admin() then
    v_out := v_out || public.team_counts();
  end if;
  return v_out;
end;
$$;

-- the app icon's number (same as in the receipts migration, plus this chat
-- and our team's own)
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
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = p_user))
    + public.receipts_wanted(p_user)
  else
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = p_user and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = p_user and r.status in ('open', 'quoted') and r.asked_at is not null)
  end end::integer;
$$;

-- ------------------------------------------------------------------
-- Phone alerts for our team: 'own' is only for admins (same as in the
-- reminders migration otherwise)
-- ------------------------------------------------------------------
create or replace function public.save_push(p_endpoint text, p_p256dh text, p_auth text, p_side text, p_tz text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_tz text := left(p_tz, 60);
begin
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

-- ------------------------------------------------------------------
-- Emails for what's still unread after an hour
-- ------------------------------------------------------------------
-- where our team's email goes: change it here only
create function public.team_email()
returns text
language sql
immutable
set search_path = ''
as $$
  select 'hello@coulditbethis.com';
$$;

-- people's messages our team hasn't opened
create function public.team_unread()
returns table (chat_id uuid, user_id uuid, side text, last_id bigint, first_at timestamptz, deal_id uuid)
language sql
stable
security definer
set search_path = ''
as $$
  select c.id, c.user_id, c.side, max(m.id), min(m.created_at), (array_agg(m.deal_id order by m.id desc) filter (where m.deal_id is not null))[1]
  from public.support_chats c join public.support_messages m on m.chat_id = c.id
  where c.waiting_since is not null and not m.from_team and m.kind = 'user' and m.id > c.team_read_id
  group by c.id;
$$;

-- every 10 minutes. The person: at most one a day. Our team: one email that
-- lists everything, at most one an hour, and only when something new waits.
create function public.team_chat_emails()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v record;
  v_last public.email_jobs;
  v_admin uuid;
  v_upto bigint;
  v_count integer;
  v_items jsonb;
begin
  for v in
    select c.id, c.user_id, c.side, max(m.id) as last_id
    from public.support_chats c join public.support_messages m on m.chat_id = c.id
    where m.from_team and m.id > c.read_id
    group by c.id
    having min(m.created_at) < now() - interval '1 hour' and max(m.created_at) > now() - interval '3 days'
  loop
    continue when exists (
      select 1 from public.email_jobs j where j.user_id = v.user_id and j.kind = 'team_reply' and j.created_at > now() - interval '1 day'
    );
    perform public.queue_email(v.user_id, v.side, 'team_reply', 'team_reply:' || v.id || ':' || v.last_id, null, jsonb_build_object('chat', v.id));
  end loop;

  select * into v_last from public.email_jobs where kind = 'team_unread' order by created_at desc limit 1;
  if v_last.created_at > now() - interval '1 hour' then
    return;
  end if;
  if not exists (
    select 1 from public.team_unread() u where u.first_at < now() - interval '1 hour' and u.last_id > coalesce((v_last.data ->> 'upto')::bigint, 0)
  ) then
    return;
  end if;
  select id into v_admin from public.profiles where role = 'admin' order by created_at limit 1; -- only to hang the job on
  if v_admin is null then
    return;
  end if;
  select max(x.last_id), max(x.n), jsonb_agg(x.line order by x.first_at) filter (where x.place <= 8) into v_upto, v_count, v_items
  from (
    select u.last_id, u.first_at, count(*) over () as n, row_number() over (order by u.first_at) as place,
      coalesce(left(nullif(btrim(case when u.side = 'shopper' then s.name else p.display_name end), ''), 30), 'No name')
        || ' (' || u.side || ')' || coalesce(', ' || left(d.title, 35), '') as line
    from public.team_unread() u
    join public.profiles p on p.id = u.user_id
    left join public.shoppers s on s.id = u.user_id
    left join public.deals d on d.id = u.deal_id
  ) x;
  perform public.queue_email(v_admin, 'admin', 'team_unread', 'team_unread:' || v_upto, null,
    jsonb_build_object('upto', v_upto, 'count', v_count, 'items', v_items));
end;
$$;

-- (same as in the delivered_email migration, plus the two above)
create or replace function public.email_current(j public.email_jobs)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when j.kind = 'team_reply' then exists (
      select 1 from public.support_chats c join public.support_messages m on m.chat_id = c.id
      where c.id::text = j.data ->> 'chat' and m.from_team and m.id > c.read_id)
    when j.kind = 'team_unread' then exists (select 1 from public.team_unread())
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

-- (same as in the deal_timers_emails migration, but our team's goes to team_email)
create or replace function public.take_email(p_id uuid)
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
  if j.kind = 'team_unread' then
    v_to := public.team_email();
  else
    select nullif(u.email, '') into v_to from auth.users u where u.id = j.user_id;
  end if;
  if v_to is null then
    update public.email_jobs set status = 'failed', error = 'No email address on this account' where id = j.id;
    return null;
  end if;
  update public.email_jobs set taken_at = now() where id = j.id;
  return jsonb_build_object('to', v_to, 'side', j.side, 'kind', j.kind, 'deal', j.deal_id, 'data', j.data);
end;
$$;

create or replace function public.failed_emails()
returns table (id uuid, side text, kind text, deal_id uuid, data jsonb, error text, created_at timestamptz, name text, email text)
language sql
stable
security definer
set search_path = ''
as $$
  select j.id, j.side, j.kind, j.deal_id, j.data, j.error, j.created_at,
    coalesce(nullif(btrim(p.display_name), ''), 'No name'), case when j.kind = 'team_unread' then public.team_email() else u.email::text end
  from public.email_jobs j
  join public.profiles p on p.id = j.user_id
  join auth.users u on u.id = j.user_id
  where j.status = 'failed' and public.is_admin()
  order by j.created_at desc limit 100;
$$;

-- ------------------------------------------------------------------
-- Access
-- ------------------------------------------------------------------
revoke execute on function
  public.is_my_support_chat(uuid), public.can_add_support_photo(text), public.check_support_photos(uuid, text[]),
  public.team_send(text, text, uuid, text, text[]), public.team_reply(uuid, text, text[]), public.team_read(text), public.team_seen(uuid, boolean),
  public.note_report(), public.unread_team(uuid, text), public.team_counts(), public.team_email(), public.team_unread(), public.team_chat_emails()
  from public, anon, authenticated;
grant execute on function
  public.is_my_support_chat(uuid), public.can_add_support_photo(text),
  public.team_send(text, text, uuid, text, text[]), public.team_reply(uuid, text, text[]), public.team_read(text), public.team_seen(uuid, boolean)
  to authenticated;

-- live, like the deal chats
alter publication supabase_realtime add table public.support_messages;

select cron.schedule('team-chat-emails', '8-58/10 * * * *', 'select public.team_chat_emails()');
