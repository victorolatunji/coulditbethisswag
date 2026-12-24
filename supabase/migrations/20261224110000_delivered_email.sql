-- The client gets an email when the shopper marks the deal as Delivered
-- (HEIS, 24 Dec 2026): check the piece, then Item arrived or report a problem.
-- The last reminder two days later stays.
create function public.email_delivered(p_deal uuid)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform public.queue_deal_email(p_deal, 'client', 'delivered', p_deal::text);
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the stage itself
end;
$$;
revoke execute on function public.email_delivered(uuid) from public, anon, authenticated;

-- (same as in the deal_timers_emails migration, plus delivered)
create or replace function public.email_current(j public.email_jobs)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when j.kind = 'request_ask' then exists (
      select 1 from public.requests r
      where r.id::text in (select jsonb_array_elements_text(j.data -> 'ids')) and r.status in ('open', 'quoted') and r.asked_at is not null)
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'cancel_ask', 'arrived_last', 'delivered', 'shipped') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'arrived_last' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'delivered' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'shipped' then d.tracking is not distinct from (j.data ->> 'tracking')
        else d.status = 'active' and d.stage::text = j.data ->> 'stage' and d.cancel_requested_at is null
          and (d.escalated_at is null or d.escalation_done_at is not null)
      end)
    else true
  end;
$$;

-- (same as in the deal_timers_emails migration, plus the email at Delivered)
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
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The deal is now: ' || initcap(p_stage::text) || '.' ||
    case when p_stage = 'delivered'
      then ' Check your piece, then tap Item arrived to rate and finish. It finishes by itself in 3 days unless a problem is reported.'
      when p_stage = 'shipped' and v_deal.tracking is not null
      then ' ' || v_deal.courier || ', tracking ' || v_deal.tracking || '.'
      else '' end);
  if p_stage = 'shipped' then
    perform public.email_shipped(p_deal);
  elsif p_stage = 'delivered' then
    perform public.email_delivered(p_deal);
  end if;
end;
$$;
