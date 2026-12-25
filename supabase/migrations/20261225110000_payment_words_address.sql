-- After HEIS's first pretend payment (25 Dec 2026): the client hears that
-- their card was charged, and the address shows for a shorter time.

-- ------------------------------------------------------------------
-- The address: the shopper gets it when it's nearly time to ship
-- ------------------------------------------------------------------
-- Up to the receipt limit: once the deal is Checked (the receipt is in).
-- Above it: once our team approved the receipt. Until then only the city and
-- country, from the real address. From Delivered on, or when the deal ends,
-- both people only see the city and country. Our team keeps the full one,
-- for lost or wrong deliveries (p_team, on the admin side).
drop function public.deal_address(uuid);
create function public.deal_address(p_deal uuid, p_team boolean default false)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_me uuid := (select auth.uid());
  v_address jsonb;
  v_place jsonb;
  v_big boolean;
begin
  select * into d from public.deals where id = p_deal;
  select a.address into v_address from public.deal_addresses a where a.deal_id = p_deal;
  if v_address is null or v_me is null then
    return null;
  end if;
  if p_team then
    return case when public.is_admin() then v_address end;
  end if;
  if v_me is distinct from d.client_id and v_me is distinct from d.shopper_id then
    return null;
  end if;

  v_place := jsonb_build_object('city', v_address -> 'city', 'country', v_address -> 'country');
  if d.status <> 'active' or d.stage >= 'delivered' then
    return v_place;
  end if;
  if v_me = d.client_id then
    return v_address;
  end if;
  select q.item_price > s.receipt_from into v_big from public.quotes q, public.payment_settings s where q.id = d.quote_id;
  if v_big and not exists (select 1 from public.deal_receipts r where r.deal_id = p_deal and r.status = 'approved') then
    return v_place || jsonb_build_object('waiting', 'approved');
  end if;
  if d.stage < 'checked' then
    return v_place || jsonb_build_object('waiting', 'checked');
  end if;
  return v_address;
end;
$$;

-- ------------------------------------------------------------------
-- What the client was charged. Only for them: the shopper sees the quote.
-- ------------------------------------------------------------------
create function public.my_charge(p_deal uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select p.total from public.payments p
  where p.deal_id = p_deal and p.client_id = (select auth.uid()) and p.status = 'paid';
$$;

-- one email to the client, the moment the card is charged: when Sourcing
-- starts, or at Accept for luxury pieces
create function public.email_charged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.queue_deal_email(new.deal_id, 'client', 'charged', new.id::text,
    jsonb_build_object('total', new.total::text, 'luxury', new.luxury, 'test', coalesce(new.test, true)));
  return new;
exception when others then
  raise warning 'charge email not written: %', sqlerrm; -- never in the way of a payment
  return new;
end;
$$;
create trigger payments_email_charged after update on public.payments
  for each row when (new.status = 'paid' and new.deal_id is not null and new.todo is null
    and (old.status <> 'paid' or old.deal_id is null))
  execute function public.email_charged();

-- ------------------------------------------------------------------
-- Checking: above the receipt limit, "Checked" waits for our team
-- ------------------------------------------------------------------
-- Both people may know that our team is looking. Why, or what's wrong with a
-- receipt, stays between the shopper and our team.
alter table public.deals add column reviewing boolean not null default false;

create function public.start_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.reviewing := new.pay_state is not null and new.stage = 'checked' and new.status = 'active'
    and (select q.item_price > s.receipt_from from public.quotes q, public.payment_settings s where q.id = new.quote_id)
    and not exists (select 1 from public.deal_receipts r where r.deal_id = new.id and r.status = 'approved');
  return new;
end;
$$;
create trigger deals_review before update of stage on public.deals
  for each row when (new.stage is distinct from old.stage) execute function public.start_review();

-- our team approved the receipt: now it's Checked. The time to ship counts from here.
create function public.end_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.deals set reviewing = false, moved_at = now()
  where id = new.deal_id and reviewing and status = 'active';
  if found then
    insert into public.messages (deal_id, sender_id, kind, body)
    values (new.deal_id, null, 'system', 'The deal is now: Checked. Review done. Next step: shipping.');
  end if;
  return null;
end;
$$;
create trigger receipts_end_review after update of status on public.deal_receipts
  for each row when (new.status = 'approved' and old.status <> 'approved') execute function public.end_review();

-- deals that are at this step right now
update public.deals d set reviewing = true
from public.quotes q, public.payment_settings s
where q.id = d.quote_id and d.status = 'active' and d.stage = 'checked' and d.pay_state is not null and q.item_price > s.receipt_from
  and not exists (select 1 from public.deal_receipts r where r.deal_id = d.id and r.status = 'approved');

-- no "Any update?" to a shopper who is waiting for us
create function public.waiting_on_us(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.deals d join public.deal_receipts r on r.deal_id = d.id
    where d.id = p_deal and d.reviewing and r.status = 'waiting');
$$;

-- the three below: same as before, except for that and the words for Checking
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
    and not public.waiting_on_us(d.id)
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

create or replace function public.deal_nudges()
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
      and not public.waiting_on_us(x.id)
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
  v_title := case when new.body like 'The deal is now: Checking%' then 'Checking'
                  when new.body like 'The deal is now:%' then initcap(v_deal.stage::text)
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
        when 'checked' then case
          when v_deal.reviewing then ' · Our team is reviewing it before it ships'
          when new.body like '%Review done%' then ' · Review done. Next: shipped'
          else ' · Checked by ' || v_shopper || '. Next: shipped' end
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

-- same as before, with clearer lines for Sourcing and Checked
create or replace function public.set_deal_stage(p_deal uuid, p_stage public.deal_stage)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_reviewing boolean;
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
  -- waiting for our team's look at the receipt: Checking, not Checked yet
  select reviewing into v_reviewing from public.deals where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The deal is now: ' || case when p_stage = 'checked' and v_reviewing then 'Checking' else initcap(p_stage::text) end || '.' ||
    case when p_stage = 'checked' and v_reviewing
      then ' The shopper has the piece. Our team is reviewing it before it ships.'
      when p_stage = 'checked'
      then ' The shopper has checked the piece. Next step: shipping.'
      when p_stage = 'delivered'
      then ' Check your piece, then tap Item arrived to rate and finish. It finishes by itself in 3 days unless a problem is reported.'
      when p_stage = 'shipped' and v_deal.tracking is not null
      then ' ' || v_deal.courier || ', tracking ' || v_deal.tracking || '.'
      when p_stage = 'sourcing' and v_deal.pay_state = 'paid'
      then ' Payment confirmed.'
      else '' end);
  if p_stage = 'shipped' then
    perform public.email_shipped(p_deal);
  elsif p_stage = 'delivered' then
    perform public.email_delivered(p_deal);
  end if;
end;
$$;

revoke execute on function public.deal_address(uuid, boolean), public.my_charge(uuid), public.email_charged(),
  public.start_review(), public.end_review(), public.waiting_on_us(uuid) from public, anon, authenticated;
grant execute on function public.deal_address(uuid, boolean), public.my_charge(uuid) to authenticated;
