-- Auto-finish: a deal finishes by itself 3 days after it's marked
-- Delivered, in case the client forgets to tap "It arrived: finish the
-- deal". Not while a problem report is open (the payout stays on hold
-- until an admin decides). A check runs every hour.

alter table public.deals add column delivered_at timestamptz;

-- deals already at Delivered start their 3 days from their last change
update public.deals set delivered_at = updated_at
where stage = 'delivered' and delivered_at is null;

-- remember when a deal reaches Delivered (otherwise as before: paused
-- while a cancel request is waiting, and only forward)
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

  update public.deals
    set stage = p_stage,
        delivered_at = case when p_stage = 'delivered' then now() else delivered_at end
    where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The deal is now: ' || initcap(p_stage::text) || '.' ||
    case when p_stage = 'delivered'
      then ' It finishes automatically in 3 days unless a problem is reported.'
      else '' end);
end;
$$;

-- finish every delivered deal whose 3 days are up
create function public.auto_finish_deals()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal record;
  v_count integer := 0;
begin
  for v_deal in
    select id from public.deals
    where status = 'active'
      and stage = 'delivered'
      and not payout_hold
      and delivered_at < now() - interval '3 days'
    for update skip locked
  loop
    insert into public.messages (deal_id, sender_id, kind, body)
    values (v_deal.id, null, 'system', 'Deal finished automatically 3 days after delivery.');
    update public.deals
      set status = 'completed', end_reason = 'completed', closed_at = now()
      where id = v_deal.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

-- only the database itself runs it, not the app
revoke execute on function public.auto_finish_deals() from public, anon, authenticated;

-- the hourly check (Supabase's built-in scheduler)
create extension if not exists pg_cron;
select cron.schedule('auto-finish-deals', '0 * * * *', 'select public.auto_finish_deals()');
