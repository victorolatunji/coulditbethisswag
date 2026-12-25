-- Two fixes after HEIS's tests (25 Dec 2026).

-- 1. Canadian dollars for the accounts that still had the old default. We
-- can't tell who picked US dollars on purpose: they can pick them again in
-- Profile. Requests, quotes and deals keep the currency they were made in.
update public.profiles set currency = 'CAD' where currency = 'USD';

-- 2. A client who cancels a deal gets no email about it: they just did it
-- themselves. The chat still says it, and the shopper still gets theirs.
create or replace function public.email_ended()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_kind text := case when new.status = 'completed' then 'done' else 'ended' end;
  v_more jsonb := jsonb_build_object(
    'by', case auth.uid() when new.client_id then 'client' when new.shopper_id then 'shopper' else 'admin' end,
    'reason', new.end_reason,
    'agreed', old.cancel_requested_at is not null and auth.uid() = new.shopper_id,
    'reviewed', old.payout_hold);
begin
  if auth.uid() is null then
    return null;
  end if;
  if v_kind = 'done' or auth.uid() is distinct from new.client_id then
    perform public.queue_deal_email(new.id, 'client', v_kind, new.id::text, v_more);
  end if;
  perform public.queue_deal_email(new.id, 'shopper', v_kind, new.id::text, v_more);
  return null;
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the ending itself
  return null;
end;
$$;
