-- Worlds first, and a world limit for new shoppers.
--
-- 1. A request sent to all shoppers counts as new (the red number on
--    Requests) only for shoppers who shop in its world. Everyone can still
--    see and quote it; the app lists the shopper's worlds first.
-- 2. New (not yet vetted) shoppers can pick up to 3 worlds, vetted ones up
--    to 9. Anyone can swap (drop one, pick another). Anyone already over
--    keeps theirs, but can't add more. The app uses the same numbers:
--    src/lib/shopper-levels.ts.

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
  v_worlds text[] := coalesce((select s.worlds from public.shoppers s where s.id = auth.uid()), '{}');
begin
  if v_me is null then
    return v_out;
  end if;

  -- client side
  v_out := v_out || jsonb_build_object(
    'orders',
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = v_me and r.status in ('open', 'quoted') and q.status = 'pending')
    + public.unread_deals(v_me, false)
  );

  -- shopper side
  if exists (select 1 from public.shoppers s where s.id = v_me and not s.suspended and not s.quoting_paused) then
    v_out := v_out || jsonb_build_object(
      'requests',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.client_id <> v_me
          and (r.shopper_id is null or r.shopper_id = v_me)
          -- only requests in my worlds count as new (or sent to me, or with
          -- no world, or when I haven't picked worlds yet)
          and (r.shopper_id = v_me or r.world is null or v_worlds = '{}' or r.world = any (v_worlds))
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me)),
      'deals', public.unread_deals(v_me, true),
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
      (select count(*) from public.shoppers where not vetted and vetting_applied_at is not null)
    );
  end if;

  return v_out;
end;
$$;


create function public.limit_new_shopper_worlds()
returns trigger
language plpgsql
set search_path = ''
as $$
declare
  v_max integer := case when new.vetted then 9 else 3 end;
begin
  if public.is_trusted() then
    return new;
  end if;
  if coalesce(array_length(new.worlds, 1), 0) > v_max
    and coalesce(array_length(new.worlds, 1), 0) > coalesce(array_length(old.worlds, 1), 0) then
    raise exception 'You can pick up to % worlds.', v_max;
  end if;
  return new;
end;
$$;

create trigger shoppers_world_limit before update of worlds on public.shoppers
  for each row execute function public.limit_new_shopper_worlds();
