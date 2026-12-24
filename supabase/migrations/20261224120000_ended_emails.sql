-- One email each to the client and the shopper when a person ends a deal
-- (HEIS, 24 Dec 2026): Item arrived, a cancel, or our team's decision. Deals
-- that end by themselves already send their own, and nobody is signed in then.
create function public.email_ended()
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
  perform public.queue_deal_email(new.id, 'client', v_kind, new.id::text, v_more);
  perform public.queue_deal_email(new.id, 'shopper', v_kind, new.id::text, v_more);
  return null;
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the ending itself
  return null;
end;
$$;
revoke execute on function public.email_ended() from public, anon, authenticated;

create trigger deals_email_ended
  after update of status on public.deals
  for each row when (old.status = 'active' and new.status <> 'active')
  execute function public.email_ended();
