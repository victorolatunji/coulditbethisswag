-- After HEIS's full test deal (25 Dec 2026): shorter alerts that say what's
-- next, the real delivery city in the Shipped email, and what was really
-- charged on our team's side.

-- same as before, with shorter words for the client, and no alert to them
-- for accepting a quote themselves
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
  if not v_chat and new.body like 'Quote accepted%' then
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
        when 'delivered' then ' · Has it arrived? Tap to confirm.'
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

-- the city from the pay page, not the one on the request. Never the full
-- address: emails get forwarded.
create or replace function public.email_shipped(p_deal uuid)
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
    'city', coalesce(
      (select concat_ws(', ', nullif(a.address ->> 'city', ''), case a.address ->> 'country' when 'GB' then 'UK' else a.address ->> 'country' end)
        from public.deal_addresses a where a.deal_id = p_deal),
      (select r.ship_to from public.requests r where r.id = d.request_id))));
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the stage itself
end;
$$;

-- what each deal's card was charged or is held for. Our team only.
create function public.deal_charges(p_deals uuid[])
returns table (deal_id uuid, total numeric, status text)
language sql
stable
security definer
set search_path = ''
as $$
  select distinct on (p.deal_id) p.deal_id, p.total, p.status
  from public.payments p
  where public.is_admin() and p.deal_id = any (p_deals)
  order by p.deal_id, p.created_at desc;
$$;
revoke execute on function public.deal_charges(uuid[]) from public, anon, authenticated;
grant execute on function public.deal_charges(uuid[]) to authenticated;
