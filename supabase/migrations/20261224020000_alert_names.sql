-- Phone alerts say who they're from, with that person's photo where the phone
-- shows one (Android and computers; iPhones only show our icon). And alerts
-- can be switched off on one device. What was written stays in the app.

alter table public.push_jobs add column face text; -- the sender's profile photo

-- the notification switches in Profile, saved to the account. No row: as
-- below. News and offers stay off until the person turns them on.
create table public.notify_settings (
  user_id uuid primary key default auth.uid() references public.profiles (id) on delete cascade,
  -- client side
  quotes boolean not null default true, -- quotes and orders
  messages boolean not null default true,
  drops boolean not null default true,
  news boolean not null default false,
  -- shopper side
  requests boolean not null default true,
  deals boolean not null default true, -- messages and deals
  shopper_news boolean not null default false
);
alter table public.notify_settings enable row level security;
revoke all on public.notify_settings from public, anon, authenticated;
grant select, insert, update on public.notify_settings to authenticated;
create policy "own settings: see" on public.notify_settings
  for select to authenticated using (user_id = (select auth.uid()));
create policy "own settings: add" on public.notify_settings
  for insert to authenticated with check (user_id = (select auth.uid()));
create policy "own settings: change" on public.notify_settings
  for update to authenticated using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));

-- is this alert wanted? (p_setting is one of the columns above)
create function public.wants_push(p_user uuid, p_side text, p_setting text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.push_phones where user_id = p_user and p_side = any (sides))
    and coalesce(
      (select (to_jsonb(s) ->> p_setting)::boolean from public.notify_settings s where s.user_id = p_user),
      p_setting not in ('news', 'shopper_news')
    );
$$;

-- same as in phone_alerts, plus the switch it belongs to and the photos
drop function public.queue_push(uuid, text, text, text, text, text, uuid);
create function public.queue_push(
  p_user uuid, p_side text, p_title text, p_body text, p_path text, p_tag text, p_request uuid, p_setting text,
  p_face text default null, p_photo text default null
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if not public.wants_push(p_user, p_side, p_setting) then
    return;
  end if;
  delete from public.push_jobs where created_at < now() - interval '1 hour';
  insert into public.push_jobs (user_id, side, title, body, path, tag, photo, face)
  values (p_user, p_side, p_title, left(p_body, 160), p_path, p_tag, coalesce(p_photo, (
    select i.photos[1] from public.requests r join public.items i on i.id::text = r.product_id
    where r.id = p_request and i.state = 'published'
  )), p_face)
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
        and exists (select 1 from auth.sessions s where s.user_id = p.user_id)
    ), '[]'::jsonb)
  );
end;
$$;

-- a new quote: tell the client which shopper sent it
create or replace function public.push_on_quote()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_request public.requests;
  v_shopper public.shoppers;
begin
  select * into v_request from public.requests where id = new.request_id;
  select * into v_shopper from public.shoppers where id = new.shopper_id;
  perform public.queue_push(v_request.client_id, 'client', left(v_shopper.name, 40) || ' sent a quote', v_request.title,
    '/orders', 'request-' || v_request.id, v_request.id, 'quotes', v_shopper.photo_url);
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;

-- a request sent to one shopper personally. No client name: the app only
-- shows it once there's a deal.
create or replace function public.push_on_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.shopper_id <> new.client_id then
    perform public.queue_push(new.shopper_id, 'shopper', 'New request for you', new.title,
      '/shopper/requests', 'request-' || new.id, new.id, 'requests');
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;

-- a chat message or deal update: tell the other person, or both when nobody
-- in the deal did it (like a deal that finishes by itself)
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
                  else 'Deal update' end;

  if v_deal.client_id is distinct from v_by then
    v_body := v_item || ' · with ' || v_shopper;
    if not v_chat and new.body like 'The deal is now:%' then
      v_body := v_item || case v_deal.stage::text
        when 'sourcing' then ' · ' || v_shopper || ' is getting it. Next: checked'
        when 'checked' then ' · Checked by ' || v_shopper || '. Next: shipped'
        when 'shipped' then ' · On its way from ' || v_shopper || '. Next: delivered'
        when 'delivered' then ' · Check it, then tap Item arrived'
        else '' end;
    end if;
    perform public.queue_push(v_deal.client_id, 'client',
      case when v_chat then v_shopper || ' sent a message' else v_title end,
      case when v_chat then 'Your shopper · ' || v_item else v_body end,
      '/chats/' || v_deal.id, v_tag, v_deal.request_id, case when v_chat then 'messages' else 'quotes' end, v_shopper_face);
  end if;

  if v_deal.shopper_id is distinct from v_by then
    perform public.queue_push(v_deal.shopper_id, 'shopper',
      case when v_chat then v_client || ' sent a message'
           when new.body like 'Quote accepted%' then v_client || ' accepted your quote'
           else v_title end,
      case when v_chat then 'Your client · ' || v_item
           when new.body like 'Quote accepted%' then v_item
           else v_item || ' · with ' || v_client end,
      '/shopper/chats/' || v_deal.id, v_tag, v_deal.request_id, 'deals', v_client_face);
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;

-- the switch in Profile, turned off: this device stops getting that side's
-- alerts. Says whether the other side still uses it (one browser can hold both).
create function public.drop_push(p_endpoint text, p_side text)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.push_phones set sides = array_remove(sides, p_side)
  where endpoint = p_endpoint and user_id = auth.uid();
  delete from public.push_phones where endpoint = p_endpoint and user_id = auth.uid() and sides = '{}';
  return exists (select 1 from public.push_phones where endpoint = p_endpoint and user_id = auth.uid());
end;
$$;

revoke execute on function
  public.wants_push(uuid, text, text),
  public.queue_push(uuid, text, text, text, text, text, uuid, text, text, text), public.drop_push(text, text)
  from public, anon, authenticated;
grant execute on function public.drop_push(text, text) to authenticated;
