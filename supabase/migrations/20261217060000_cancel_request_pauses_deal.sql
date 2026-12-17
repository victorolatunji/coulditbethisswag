-- While a client's cancel request is waiting, the deal is paused: the
-- shopper can't move it to any new stage until they agree or decline.
-- (Before, only moving to Shipped was blocked.)

create or replace function public.set_deal_stage(p_deal uuid, p_stage public.deal_stage)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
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
  if p_stage <= v_deal.stage then
    raise exception 'A deal can only move forward';
  end if;

  update public.deals set stage = p_stage where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'The deal is now: ' || initcap(p_stage::text) || '.');
end;
$$;
