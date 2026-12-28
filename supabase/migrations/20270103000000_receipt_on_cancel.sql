-- A cancel request that comes just after the shopper bought the piece: the
-- alert says to send the receipt now, and opens the receipt form. Sending it
-- shows the piece is bought, so with no answer our team decides.

-- the shopper picked "I'll buy it", the client asked to cancel, and we can't
-- tell yet if the piece is bought
create function public.can_prove_bought(p_deal uuid) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (
    select 1 from public.deals d join public.deal_buyers b on b.deal_id = d.id and b.buyer = 'shopper'
    where d.id = p_deal and d.status = 'active' and d.stage = 'sourcing' and d.cancel_requested_at is not null and d.frozen_at is null
  ) and not public.is_bought(p_deal);
$$;
revoke execute on function public.can_prove_bought(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.push_on_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
                  when not v_chat and new.body like 'No answer to the cancel request%' then 'Our team decides the cancel'
                  when new.body like 'Last reminder%' then case when v_deal.stage = 'accepted' then 'Last day to start' else 'Last day to check it' end
                  when not v_chat and new.body like 'New price asked%' then 'New price to answer'
                  when not v_chat and new.body like 'New price accepted%' then 'New price accepted'
                  when not v_chat and new.body like 'The client asked to cancel%' then v_client || ' asked to cancel'
                  else 'Deal update' end;
  if not v_chat and (new.body like 'Quote accepted%' or new.body like 'New price accepted%') then
    v_only := 'shopper'; -- the client just did it themselves
  elsif not v_chat and new.body like 'Last reminder%' then
    v_only := case when v_deal.stage = 'accepted' then 'shopper' else 'client' end;
  end if;

  if v_deal.client_id is distinct from v_by and v_only <> 'shopper' then
    v_body := v_item || ' · with ' || v_shopper;
    if not v_chat and new.body like 'The deal is now:%' then
      v_body := v_item || case v_deal.stage::text
        when 'sourcing' then ' · ' || v_shopper || ' is on it. Checking next.'
        when 'checked' then case
          when v_deal.reviewing then ' · Our team is reviewing the item. Shipping next.'
          when new.body like '%Review done%' then ' · Review done. Shipping next.'
          else ' · Checked by ' || v_shopper || '. Shipping next.' end
        when 'shipped' then ' · On its way to you.'
        when 'delivered' then ' · Has it arrived? Confirm delivery and rate shopper.'
        else '' end;
    elsif not v_chat and new.body like 'New price asked%' then
      v_body := v_item || ' · Accept it, or get a full refund';
    elsif v_only = 'client' then
      v_body := v_item || ' · Confirm delivery and rate shopper, or report a problem';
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
           when new.body like 'New price accepted%' then v_item || ' · You can carry on'
           when not v_chat and new.body like 'The client asked to cancel%' and public.can_prove_bought(v_deal.id) then v_item || ' · Already bought it? Send your receipt now.'
           when v_only = 'shopper' then v_item || ' · Move it to Sourcing, or it''s cancelled'
           else v_item || ' · with ' || v_client end,
      '/shopper/chats/' || v_deal.id || case when not v_chat and new.body like 'The client asked to cancel%' and public.can_prove_bought(v_deal.id) then '?receipt=1' else '' end, v_tag, v_deal.request_id, 'deals', v_client_face);
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.due_reminders()
 RETURNS TABLE(user_id uuid, side text, setting text, kind text, key text, title text, body text, path text, tag text, request_id uuid, face text)
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    d.item || ' · Confirm delivery and rate shopper, or report a problem', '/chats/' || d.id, 'order-' || d.id, d.request_id, d.photo_url
  from d, t
  where t.name = 'arrived' and d.stage = 'delivered' and not d.payout_hold and d.delivered_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'cancel', 'cancel:' || d.id || d.cancel_requested_at, d.client || ' asked to cancel',
    d.item || case when public.is_bought(d.id) then ' · Answer, or our team decides'
      when public.can_prove_bought(d.id) then ' · Answer, or it cancels by itself. Already bought it? Send your receipt now.'
      else ' · Answer, or it cancels by itself' end, '/shopper/chats/' || d.id || case when public.can_prove_bought(d.id) then '?receipt=1' else '' end, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'cancel' and d.cancel_requested_at < now() - t.wait
  union all
  select d.shopper_id, 'shopper', 'deals', 'start', 'start:' || d.id, 'Started on it yet?',
    d.item || ' · ' || d.client || ' is waiting. Move it to Sourcing', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'start' and not d.luxury and d.stage = 'accepted' and d.cancel_requested_at is null
    and greatest(d.moved_at, d.start_from) < now() - t.wait -- not before the money is ready
  union all
  select d.shopper_id, 'shopper', 'deals', 'stuck', 'stuck:' || d.id || extract(epoch from d.moved_at)::bigint, 'Any update?',
    d.item || ' · ' || d.client || ' is waiting. Move it on, or send a message', '/shopper/chats/' || d.id, 'order-' || d.id, d.request_id, d.avatar_url
  from d, t
  where t.name = 'stuck' and not d.luxury and d.stage in ('sourcing', 'checked') and d.cancel_requested_at is null and d.moved_at < now() - t.wait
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
$function$;

CREATE OR REPLACE FUNCTION public.send_receipt(p_deal uuid, p_bought text, p_paid numeric, p_currency text, p_files jsonb, p_reason text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d public.deals;
  q public.quotes;
  v_last text;
  v_files jsonb;
  v_signs text[] := '{}';
begin
  select * into d from public.deals where id = p_deal for update;
  if not found or d.shopper_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  select status into v_last from public.deal_receipts where deal_id = p_deal order by created_at desc limit 1;
  if d.status not in ('active', 'completed') then
    raise exception 'This deal is closed';
  end if;
  if (v_last is null or v_last not in ('again', 'strike')) and (d.stage <> 'sourcing' or v_last is not null) then
    raise exception '%', case when v_last is null then 'Move the deal to Sourcing first.' else 'You already sent the receipt.' end;
  end if;
  if v_last is null and exists (select 1 from public.deal_buyers where deal_id = p_deal and buyer = 'company' and paid_at is null) then
    raise exception 'We haven''t paid for this one yet. Tell our team where to buy it first.';
  end if;
  if p_bought is null or p_bought not in ('store', 'online', 'private') then
    raise exception 'Pick where you bought it.';
  end if;
  if p_paid is null or p_paid <= 0 or p_paid >= 1000000000 then
    raise exception 'Add the item price you paid.';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Pick the currency.';
  end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) not between 1 and 6 then
    raise exception 'Add 1 to 6 photos or files.';
  end if;

  -- only files really uploaded to this deal's folder, and only what we know
  select jsonb_agg(jsonb_build_object(
      'path', o.name, 'kind', f ->> 'kind', 'live', coalesce(f ->> 'live', '') = 'true',
      'hash', substring(f ->> 'hash' from '^[0-9a-f]{64}$'), 'etag', o.metadata ->> 'eTag', 'mark', left(f ->> 'mark', 40)))
    into v_files
    from jsonb_array_elements(p_files) f
    join storage.objects o on o.bucket_id = 'receipts' and o.name = f ->> 'path' and public.photo_deal(o.name) = p_deal
    where f ->> 'kind' in ('receipt', 'piece');
  if coalesce(jsonb_array_length(v_files), 0) <> jsonb_array_length(p_files) then
    raise exception 'A photo didn''t upload. Try again.';
  end if;
  if not v_files @> '[{"kind": "receipt"}]' then
    raise exception 'Add the receipt.';
  end if;
  if p_bought <> 'store' and not v_files @> '[{"kind": "piece"}]' then
    raise exception 'Add a photo of the piece.';
  end if;

  select * into q from public.quotes where id = d.quote_id;
  if p_currency = q.currency and abs(p_paid - q.item_price) > q.item_price * 0.05 then
    v_signs := v_signs || 'price'::text;
  end if;
  if exists (
    select 1 from public.deal_receipts r, jsonb_array_elements(r.files) old_f, jsonb_array_elements(v_files) f
    where r.deal_id <> p_deal and (old_f ->> 'hash' = f ->> 'hash' or old_f ->> 'etag' = f ->> 'etag')
  ) then
    v_signs := v_signs || 'same_file'::text;
  end if;
  if exists (select 1 from jsonb_array_elements(v_files) f where f ->> 'mark' <> '') then
    v_signs := v_signs || 'edited'::text;
  end if;
  if v_files @> jsonb_build_array(jsonb_build_object('kind', case when p_bought = 'store' then 'receipt' else 'piece' end, 'live', false)) then
    v_signs := v_signs || 'not_live'::text;
  end if;

  insert into public.deal_receipts (deal_id, shopper_id, bought, paid, currency, files, signs, reason)
  values (p_deal, d.shopper_id, p_bought, p_paid, p_currency, v_files, v_signs,
    case when 'price' = any (v_signs) then nullif(left(btrim(coalesce(p_reason, '')), 200), '') end);
  if d.cancel_requested_at is not null and d.status = 'active' and d.stage = 'sourcing' then
    -- the client asked to cancel, and this shows it's bought: the deal moves to
    -- Checked, but stays paused until the shopper answers or our team decides
    update public.deals set stage = 'checked' where id = p_deal;
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system', 'The deal is now: Checking. The shopper has the piece. The cancel request is still waiting for an answer. With no answer, our team decides.');
  elsif d.status = 'active' and d.stage = 'sourcing' then
    perform public.set_deal_stage(p_deal, 'checked');
  elsif d.status = 'active' and d.stage = 'checked' then
    update public.deals set reviewing = true where id = p_deal and not reviewing and public.receipt_first(p_deal);
  end if;
end;
$function$;
