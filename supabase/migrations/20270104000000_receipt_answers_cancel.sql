-- Sending the receipt while the client's cancel request waits now answers it:
-- the piece is bought, so the request is declined and the deal carries on.
-- The client is told why, in the chat and by alert, but never about a receipt.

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
                  when not v_chat and (new.body like 'The shopper declined the cancel request%' or new.body like 'Cancel declined%') then 'Cancel declined'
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
        when 'delivered' then ' · Has it arrived? Confirm delivery ' || case when v_deal.pay_state = 'paid' then 'so your shopper gets paid.' else 'and rate shopper.' end
        else '' end;
    elsif not v_chat and new.body like 'New price asked%' then
      v_body := v_item || ' · Accept it, or get a full refund';
    elsif not v_chat and new.body like 'Cancel declined%' then
      v_body := v_item || ' · Already bought, so the deal carries on.' || case when v_deal.escalated_at is null then ' You can ask our team to review it.' else '' end;
    elsif not v_chat and new.body like 'The shopper declined the cancel request%' then
      v_body := v_item || ' · Open the chat to see why. The deal carries on.';
    elsif v_only = 'client' then
      v_body := v_item || ' · Confirm delivery' || case when v_deal.pay_state = 'paid' then ' so your shopper gets paid' else ' and rate shopper' end || ', or report a problem';
    end if;
    perform public.queue_push(v_deal.client_id, 'client',
      case when v_chat then v_shopper || ' sent a message' else v_title end,
      case when v_chat then 'Your shopper · ' || v_item else v_body end,
      '/chats/' || v_deal.id || case when not v_chat and (new.body like 'The deal is now: Delivered%' or v_only = 'client') then '?confirm=1' else '' end, v_tag, v_deal.request_id, case when v_chat then 'messages' else 'quotes' end, v_shopper_face);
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
    -- the client asked to cancel, and this shows it's bought: that answers the
    -- request, once for both stages. The client can still ask our team to review it.
    update public.deals set stage = 'checked', cancel_request_reason = null, cancel_requested_at = null,
        cancel_declined_at = now(), last_request_stage = 'checked' where id = p_deal;
    insert into public.messages (deal_id, sender_id, kind, body)
    select p_deal, null, 'system', 'Cancel declined: the shopper already bought the piece, so the deal carries on. It''s now at ' ||
      case when reviewing then 'Checking' else 'Checked' end || '.' from public.deals where id = p_deal;
  elsif d.status = 'active' and d.stage = 'sourcing' then
    perform public.set_deal_stage(p_deal, 'checked');
  elsif d.status = 'active' and d.stage = 'checked' then
    update public.deals set reviewing = true where id = p_deal and not reviewing and public.receipt_first(p_deal);
  end if;
end;
$function$;
