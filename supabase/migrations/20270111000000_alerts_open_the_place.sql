-- Fewer taps: phone alerts open the exact place.
-- A quote opens its own request in Orders, one new request opens that request,
-- and "send another receipt" opens the receipt form. Nothing else changes.
CREATE OR REPLACE FUNCTION public.queue_push(p_user uuid, p_side text, p_title text, p_body text, p_path text, p_tag text, p_request uuid, p_setting text, p_face text DEFAULT NULL::text, p_photo text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_id uuid;
  v_path text := p_path;
begin
  if not public.wants_push(p_user, p_side, p_setting) then
    return;
  end if;
  -- an alert about one thing opens that thing, not the list or the chat around it
  if p_path = '/orders' and p_request is not null then
    v_path := '/orders?request=' || p_request;
  elsif p_path = '/shopper/requests' and p_request is not null then
    v_path := '/shopper/requests/' || p_request;
  elsif p_side = 'shopper' and p_tag like 'receipt-%' and p_path ~ '^/shopper/chats/[0-9a-f-]+$' then
    v_path := p_path || case when p_title ilike '%shipping receipt%' then '?receipt=ship' else '?receipt=1' end;
  end if;
  delete from public.push_jobs where created_at < now() - interval '1 hour';
  insert into public.push_jobs (user_id, side, title, body, path, tag, photo, face)
  values (p_user, p_side, p_title, left(p_body, 160), v_path, p_tag, coalesce(p_photo, (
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
$function$;
