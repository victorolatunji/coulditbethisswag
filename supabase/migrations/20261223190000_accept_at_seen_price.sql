-- First come, first served between client and shopper.
-- accept_quote already locks the quote (for update), so an accept and a
-- shopper's edit or withdraw can't both win: whichever lands first wins and
-- the other gets an error. This adds one more rule: the client only accepts
-- the price they saw. If the shopper changed it a moment before, the accept
-- fails and asks them to look at the new price.
drop function if exists public.accept_quote(uuid);
create or replace function public.accept_quote(p_quote uuid, p_total numeric default null)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes;
  v_request public.requests;
  v_deal uuid;
begin
  select * into v_quote from public.quotes where id = p_quote for update;
  if not found or v_quote.status <> 'pending' then
    raise exception 'This quote is no longer available';
  end if;
  -- first come, first served: accept only the price the client saw
  if p_total is not null
     and abs((v_quote.item_price + v_quote.shopper_fee + v_quote.shipping) - p_total) > 0.005 then
    raise exception 'The shopper just changed this quote. Check the new price.';
  end if;
  if v_quote.expires_at < now() then
    raise exception 'This quote has expired. Ask the shopper to renew it.';
  end if;

  select * into v_request from public.requests where id = v_quote.request_id for update;
  if v_request.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_request.status not in ('open', 'quoted') then
    raise exception 'This request is no longer open';
  end if;

  insert into public.deals (request_id, quote_id, client_id, shopper_id, title)
  values (v_request.id, v_quote.id, v_request.client_id, v_quote.shopper_id, v_request.title)
  returning id into v_deal;

  update public.quotes set status = 'accepted' where id = v_quote.id;
  update public.quotes set status = 'declined'
    where request_id = v_request.id and id <> v_quote.id and status::text in ('pending', 'expired');
  update public.requests set status = 'accepted' where id = v_request.id;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (v_deal, null, 'system', 'Quote accepted. This chat is for this deal only.');

  return v_deal;
end;
$$;

revoke execute on function public.accept_quote(uuid, numeric) from public, anon;
grant execute on function public.accept_quote(uuid, numeric) to authenticated;
