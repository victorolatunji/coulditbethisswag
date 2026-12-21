-- Red number badges: what needs each person's attention, in one cheap call.
--   client:  Orders   = quotes waiting on your open requests + chats with new messages
--   shopper: Requests = open requests you haven't quoted on yet
--            Deals    = chats with new messages
--   admin:   Reports  = open problem reports + chat flags + appeals
--            Reviews  = cancel reviews waiting
--            Accounts = shoppers asking to be vetted

-- when each person last opened each deal chat
create table public.deal_reads (
  deal_id uuid not null references public.deals (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  read_at timestamptz not null default now(),
  primary key (deal_id, user_id)
);
alter table public.deal_reads enable row level security;
create policy "own reads" on public.deal_reads for select using (user_id = auth.uid());
grant select on public.deal_reads to authenticated;

-- opened a chat: everything in it is now read
create function public.mark_read(p_deal uuid)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.deal_reads (deal_id, user_id, read_at)
  select d.id, auth.uid(), now()
  from public.deals d
  where d.id = p_deal and auth.uid() in (d.client_id, d.shopper_id)
  on conflict (deal_id, user_id) do update set read_at = now();
$$;

-- active deals of mine with a message newer than my last visit (not my own)
create function public.unread_deals(p_me uuid, p_as_shopper boolean)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select count(*)::integer
  from public.deals d
  left join public.deal_reads r on r.deal_id = d.id and r.user_id = p_me
  where d.status = 'active'
    and (case when p_as_shopper then d.shopper_id else d.client_id end) = p_me
    and exists (
      select 1 from public.messages m
      where m.deal_id = d.id
        and m.sender_id is distinct from p_me
        and m.created_at > coalesce(r.read_at, '-infinity'::timestamptz)
    );
$$;
revoke execute on function public.unread_deals(uuid, boolean) from public, anon, authenticated;

create function public.badge_counts()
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
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me)),
      'deals', public.unread_deals(v_me, true)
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

grant execute on function public.mark_read(uuid), public.badge_counts() to authenticated;

create index if not exists quotes_status_idx on public.quotes (request_id, status);
