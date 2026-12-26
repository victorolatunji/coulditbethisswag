-- Paying shoppers, part 1 of it (HEIS, 25 Dec 2026): a shopper's payout
-- account at Stripe, and who pays for a deal. No money goes out yet.

-- ------------------------------------------------------------------
-- The payout account. Bank details and ID stay at Stripe: here is only
-- which account it is and whether it can be paid.
-- ------------------------------------------------------------------
create table public.payout_accounts (
  shopper_id uuid not null references public.shoppers (id) on delete cascade,
  test boolean not null, -- pretend money and real money are different accounts
  account_id text not null unique,
  -- started: details still needed. checking: Stripe is looking. ready: can be paid.
  status text not null default 'started' check (status in ('started', 'checking', 'ready')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  primary key (shopper_id, test)
);
create trigger payout_accounts_touch before update on public.payout_accounts
  for each row execute function public.touch_updated_at();
alter table public.payout_accounts enable row level security;
revoke all on public.payout_accounts from public, anon, authenticated;
grant select (shopper_id, test, status) on public.payout_accounts to authenticated;
grant select on public.payout_accounts to service_role;
create policy "payout accounts: own and admin read" on public.payout_accounts
  for select to authenticated using (shopper_id = (select auth.uid()) or public.is_admin());

-- only our server, after asking Stripe. The first account stays: two quick
-- taps can't leave a shopper with two.
create function public.save_payout_account(p_shopper uuid, p_test boolean, p_account text, p_status text)
returns text
language sql
security definer
set search_path = ''
as $$
  insert into public.payout_accounts as a (shopper_id, test, account_id, status)
  values (p_shopper, p_test, p_account, p_status)
  on conflict (shopper_id, test) do update
    set status = case when a.account_id = excluded.account_id then excluded.status else a.status end
  returning account_id;
$$;

-- ------------------------------------------------------------------
-- Who pays for the item and the shipping
-- ------------------------------------------------------------------
-- The shopper picks once, right after Accept, for the whole deal. The client
-- never learns which: it's in its own table, because they can read the deal.
create table public.deal_buyers (
  deal_id uuid primary key references public.deals (id) on delete cascade,
  buyer text not null check (buyer in ('shopper', 'company')),
  picked_at timestamptz not null default now()
);
alter table public.deal_buyers enable row level security;
revoke all on public.deal_buyers from public, anon, authenticated;
grant select on public.deal_buyers to authenticated, service_role;
create policy "deal buyers: shopper and admin read" on public.deal_buyers
  for select to authenticated using (public.is_deal_shopper(deal_id) or public.is_admin());

create function public.pick_buyer(p_deal uuid, p_buyer text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_shopper public.shoppers;
  v_admin uuid;
begin
  if p_buyer is null or p_buyer not in ('shopper', 'company') then
    raise exception 'Pick one.';
  end if;
  -- one at a time for each shopper, so two taps can't start two company-paid deals
  select * into v_shopper from public.shoppers where id = (select auth.uid()) for update;
  select * into d from public.deals where id = p_deal for update;
  if v_shopper.id is null or d.id is null or d.shopper_id <> v_shopper.id then
    raise exception 'Not allowed';
  end if;
  if d.status <> 'active' or d.stage <> 'accepted' or d.pay_state is null then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if exists (select 1 from public.deal_buyers where deal_id = p_deal) then
    raise exception 'You already picked. It can''t be changed for this deal.';
  end if;
  if p_buyer = 'company' and not v_shopper.vetted and exists (
    select 1 from public.deal_buyers b join public.deals o on o.id = b.deal_id
    where o.shopper_id = v_shopper.id and o.status = 'active' and b.buyer = 'company'
  ) then
    raise exception 'New shoppers can have one deal at a time that we pay for. Finish that one first, or buy this one yourself.';
  end if;
  insert into public.deal_buyers (deal_id, buyer) values (p_deal, p_buyer);

  if p_buyer = 'company' then
    begin
      for v_admin in select id from public.profiles where role = 'admin' loop
        perform public.queue_push(v_admin, 'own', 'We pay for this one', left(d.title, 80) || ' · with ' || left(v_shopper.name, 40),
          '/admin/deals/' || p_deal, 'buy-' || p_deal, d.request_id, 'team', v_shopper.photo_url);
      end loop;
    exception when others then
      raise warning 'push: %', sqlerrm; -- never stop the choice itself
    end;
  end if;
end;
$$;

-- no Sourcing before the choice (deals from before payments don't have one)
create function public.need_buyer()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not exists (select 1 from public.deal_buyers where deal_id = new.id) then
    raise exception 'First pick who pays for the item.';
  end if;
  return new;
end;
$$;
create trigger deals_need_buyer before update of stage on public.deals
  for each row when (old.stage = 'accepted' and new.stage <> 'accepted' and new.pay_state is not null)
  execute function public.need_buyer();

-- test deals that are already past that step: the shopper bought them
insert into public.deal_buyers (deal_id, buyer)
select id, 'shopper' from public.deals where pay_state is not null and (stage <> 'accepted' or status <> 'active');

revoke execute on function public.save_payout_account(uuid, boolean, text, text), public.pick_buyer(uuid, text), public.need_buyer()
  from public, anon, authenticated;
grant execute on function public.pick_buyer(uuid, text) to authenticated;
grant execute on function public.save_payout_account(uuid, boolean, text, text) to service_role;
