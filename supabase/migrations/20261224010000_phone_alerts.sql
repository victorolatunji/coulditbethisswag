-- Phone notifications: a new quote, message, deal update or personal
-- request shows on the person's phone, even with the app closed.
--
-- How it works: a new row queues a job here, and the database calls the
-- website (/api/push) with the job's id only. The website collects the job
-- with take_push (works once, within 10 minutes) and hands it to Apple's or
-- Google's push service. Nothing here can stop a quote or message from saving.

create extension if not exists pg_net with schema extensions;

-- one row per phone app or browser that said yes to notifications
create table public.push_phones (
  endpoint text primary key,
  user_id uuid not null references public.profiles (id) on delete cascade,
  p256dh text not null,
  auth text not null,
  sides text[] not null, -- which side(s) this phone uses: client, shopper
  seen_at timestamptz not null default now()
);
create index push_phones_user_idx on public.push_phones (user_id);

create table public.push_jobs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles (id) on delete cascade,
  side text not null,
  title text not null,
  body text not null,
  path text not null,
  tag text not null, -- a newer one with the same tag replaces the older one
  photo text, -- the item's photo, when it's one of ours
  created_at timestamptz not null default now(),
  taken_at timestamptz
);

-- only the functions below touch these
alter table public.push_phones enable row level security;
alter table public.push_jobs enable row level security;
revoke all on public.push_phones, public.push_jobs from public, anon, authenticated;

-- the app signs this phone up (again on each opening, which keeps it current).
-- Only the real push services are allowed, so the website never calls anything else.
create function public.save_push(p_endpoint text, p_p256dh text, p_auth text, p_side text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
begin
  if v_me is null or p_side not in ('client', 'shopper')
    or char_length(p_endpoint) > 1000 or char_length(p_p256dh) > 200 or char_length(p_auth) > 100
    or p_endpoint !~ '^https://(fcm\.googleapis\.com|([a-z0-9-]+\.)*push\.apple\.com|([a-z0-9-]+\.)*push\.services\.mozilla\.com|([a-z0-9-]+\.)*notify\.windows\.com)/'
  then
    raise exception 'That phone can''t be added.';
  end if;
  insert into public.push_phones as p (endpoint, user_id, p256dh, auth, sides)
  values (p_endpoint, v_me, p_p256dh, p_auth, array[p_side])
  on conflict (endpoint) do update set
    user_id = v_me,
    p256dh = excluded.p256dh,
    auth = excluded.auth,
    -- someone else signed in on this phone: start again with their side only
    sides = case when p.user_id <> v_me then array[p_side]
                 when p_side = any (p.sides) then p.sides
                 else p.sides || p_side end,
    seen_at = now();
  -- the 10 phones used last
  delete from public.push_phones where endpoint in (
    select endpoint from public.push_phones where user_id = v_me order by seen_at desc offset 10
  );
end;
$$;

-- the number for the app icon, the same as the open app shows (src/lib/badges.ts)
create function public.push_badge(p_user uuid, p_side text)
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
  end)::integer;
$$;

create function public.queue_push(p_user uuid, p_side text, p_title text, p_body text, p_path text, p_tag text, p_request uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not exists (select 1 from public.push_phones where user_id = p_user and p_side = any (sides)) then
    return;
  end if;
  delete from public.push_jobs where created_at < now() - interval '1 hour';
  insert into public.push_jobs (user_id, side, title, body, path, tag, photo)
  values (p_user, p_side, p_title, left(p_body, 160), p_path, p_tag, (
    select i.photos[1] from public.requests r join public.items i on i.id::text = r.product_id
    where r.id = p_request and i.state = 'published'
  ))
  returning id into v_id;
  perform net.http_post(
    url := 'https://coulditbethis.com/api/push',
    body := jsonb_build_object('id', v_id),
    timeout_milliseconds := 10000
  );
exception when others then
  raise warning 'push not queued: %', sqlerrm; -- never stop the quote or message itself
end;
$$;

-- the website collects a job: the words, the number and the phones to send
-- to. Signed out everywhere means no phones.
create function public.take_push(p_id uuid)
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
    'side', v_job.side, 'title', v_job.title, 'body', v_job.body, 'path', v_job.path, 'tag', v_job.tag, 'photo', v_job.photo,
    'badge', public.push_badge(v_job.user_id, v_job.side),
    'phones', coalesce((
      select jsonb_agg(jsonb_build_object('endpoint', p.endpoint, 'keys', jsonb_build_object('p256dh', p.p256dh, 'auth', p.auth)))
      from public.push_phones p
      where p.user_id = v_job.user_id and v_job.side = any (p.sides)
        and exists (select 1 from auth.sessions s where s.user_id = p.user_id)
    ), '[]'::jsonb)
  );
end;
$$;

-- phones the push service says are gone (app removed, notifications off)
create function public.push_gone(p_id uuid, p_endpoints text[])
returns void
language sql
security definer
set search_path = ''
as $$
  delete from public.push_phones p using public.push_jobs j
  where j.id = p_id and j.taken_at is not null and p.user_id = j.user_id and p.endpoint = any (p_endpoints);
$$;

-- a new quote: tell the client
create function public.push_on_quote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.requests;
begin
  select * into v_request from public.requests where id = new.request_id;
  perform public.queue_push(v_request.client_id, 'client', 'New quote', v_request.title, '/orders', 'request-' || v_request.id, v_request.id);
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;
create trigger quotes_push after insert on public.quotes
  for each row execute function public.push_on_quote();

-- a request sent to one shopper personally: tell them
create function public.push_on_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.shopper_id <> new.client_id then
    perform public.queue_push(new.shopper_id, 'shopper', 'New request for you', new.title, '/shopper/requests', 'request-' || new.id, new.id);
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;
create trigger requests_push after insert on public.requests
  for each row when (new.shopper_id is not null) execute function public.push_on_request();

-- a chat message or deal update: tell the other person, or both when nobody
-- in the deal did it (like a deal that finishes by itself). What was written
-- stays in the app: it could be read on a locked phone.
-- Each order has one update alert that changes as it moves along (the item,
-- the stage and what's next), and one for its chat messages.
create function public.push_on_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_by uuid := coalesce(new.sender_id, auth.uid());
  v_title text;
  v_item text;
  v_next text := ''; -- for the client
  v_tag text;
begin
  -- the reminder about contact details comes with a message that already alerts
  if new.kind = 'system' and new.body like 'Keep chats and payments in the app%' then
    return null;
  end if;
  select * into v_deal from public.deals where id = new.deal_id;
  v_item := left(v_deal.title, 80);
  v_tag := case when new.kind = 'user' then 'chat-' else 'order-' end || v_deal.id;
  v_title := case when new.kind = 'user' then 'New message'
                  when new.body like 'Quote accepted%' then 'Quote accepted'
                  when new.body like 'The deal is now:%' then initcap(v_deal.stage::text)
                  when new.body like 'Deal finished%' then 'Deal finished'
                  when new.body like 'Deal cancelled%' then 'Deal cancelled'
                  else 'Deal update' end;
  if new.body like 'The deal is now:%' and new.kind = 'system' then
    v_next := case v_deal.stage::text
      when 'sourcing' then ' · Your shopper is getting it. Next: checked'
      when 'checked' then ' · Checked by your shopper. Next: shipped'
      when 'shipped' then ' · On its way. Next: delivered'
      when 'delivered' then ' · Check it, then tap Item arrived'
      else '' end;
  end if;
  if v_deal.client_id is distinct from v_by then
    perform public.queue_push(v_deal.client_id, 'client', v_title, v_item || v_next, '/chats/' || v_deal.id, v_tag, v_deal.request_id);
  end if;
  if v_deal.shopper_id is distinct from v_by then
    perform public.queue_push(v_deal.shopper_id, 'shopper', v_title, v_item, '/shopper/chats/' || v_deal.id, v_tag, v_deal.request_id);
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;
create trigger messages_push after insert on public.messages
  for each row execute function public.push_on_message();

revoke execute on function
  public.save_push(text, text, text, text), public.push_badge(uuid, text), public.queue_push(uuid, text, text, text, text, text, uuid),
  public.take_push(uuid), public.push_gone(uuid, text[]),
  public.push_on_quote(), public.push_on_request(), public.push_on_message()
  from public, anon, authenticated;
grant execute on function public.save_push(text, text, text, text) to authenticated;
-- the website calls these two; they only work with a job's secret id
grant execute on function public.take_push(uuid), public.push_gone(uuid, text[]) to anon;
