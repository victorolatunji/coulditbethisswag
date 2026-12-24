-- Shopper Deals menu (HEIS, 24 Dec 2026): the number stays on while a deal
-- is still running, and goes away when it's completed or ended, so an active
-- deal is never forgotten. Only in the app's menu (`live`); the phone's icon
-- number still counts only what needs the shopper. Same as 20261224080000
-- otherwise.

create or replace function public.badge_counts()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_out jsonb := '{}'::jsonb;
begin
  if v_me is null then
    return v_out;
  end if;

  -- client side
  v_out := v_out || jsonb_build_object(
    'orders',
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = v_me and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = v_me and r.status in ('open', 'quoted') and r.asked_at is not null)
    + public.unread_deals(v_me, false)
  );

  -- shopper side: deals still running stay on the Deals menu until they end
  if exists (select 1 from public.shoppers s where s.id = v_me) then
    v_out := v_out || jsonb_build_object(
      'live', (select count(*) from public.deals d where d.shopper_id = v_me and d.status = 'active')
    );
  end if;

  if exists (select 1 from public.shoppers s where s.id = v_me and not s.suspended and not s.quoting_paused) then
    v_out := v_out || jsonb_build_object(
      'requests',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.client_id <> v_me
          and (r.shopper_id is null or r.shopper_id = v_me)
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me)),
      'deals', public.unread_deals(v_me, true) + public.receipts_wanted(v_me),
      -- requests sent to me personally that I haven't quoted yet
      'for_me',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.shopper_id = v_me
          and r.client_id <> v_me
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me))
    );
  end if;

  -- admin side
  if public.is_admin() then
    v_out := v_out || jsonb_build_object(
      'reports',
      (select count(*) from public.deal_reports where status = 'open')
      + (select count(*) from public.chat_flags where status = 'open' or appeal_status = 'open'),
      'reviews',
      (select count(*) from public.deals where status = 'active' and escalated_at is not null and escalation_done_at is null),
      'accounts',
      (select count(*) from public.shoppers where not vetted and vetting_applied_at is not null),
      -- deals that stopped moving, or with a receipt to check
      'stuck', (select count(*) from public.deals d where public.is_stuck(d)
        or exists (select 1 from public.deal_receipts r where r.deal_id = d.id and r.status = 'waiting')),
      'emails', (select count(*) from public.email_jobs where status = 'failed')
    );
  end if;

  return v_out;
end;
$$;
