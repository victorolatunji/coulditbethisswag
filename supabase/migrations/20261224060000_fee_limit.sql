-- The shopper fee limit (HEIS, 24 Dec 2026): a fee can be up to 15% of the
-- item price (shipping doesn't count), or a small fixed amount on cheap
-- pieces, whichever is more. No proof of price is asked for.
--
-- One place to change it: this table. The quote form reads it to show the
-- most a shopper can charge, and the check below uses the same rows.

create table public.fee_rules (
  currency text primary key,
  max_share numeric not null check (max_share > 0 and max_share <= 1), -- 0.15 = 15% of the item price
  min_fee numeric not null check (min_fee >= 0) -- always allowed, however cheap the piece
);

insert into public.fee_rules (currency, max_share, min_fee) values
  ('USD', 0.15, 25),
  ('GBP', 0.15, 20),
  ('EUR', 0.15, 25),
  ('CAD', 0.15, 35),
  ('AUD', 0.15, 40),
  ('JPY', 0.15, 4000),
  ('NGN', 0.15, 35000);

alter table public.fee_rules enable row level security;
create policy "fee rules: everyone reads" on public.fee_rules for select using (true);
grant select on public.fee_rules to anon, authenticated;

-- the most a shopper can charge on an item price, in that currency
create function public.max_fee(p_item_price numeric, p_currency text)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round(greatest(coalesce(p_item_price, 0) * r.max_share, r.min_fee), 2)
  from public.fee_rules r
  where r.currency = coalesce(p_currency, 'USD');
$$;
revoke execute on function public.max_fee(numeric, text) from public;
grant execute on function public.max_fee(numeric, text) to authenticated;

-- New quotes, and quotes whose prices change or that are renewed, keep to
-- the limit. Quotes already sent stay as they are until then, so they can
-- still be accepted or withdrawn.
create function public.check_fee_limit()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max numeric;
begin
  if tg_op = 'UPDATE'
     and new.item_price is not distinct from old.item_price
     and new.shopper_fee is not distinct from old.shopper_fee
     and new.currency is not distinct from old.currency
     and not (new.status = 'pending' and old.status <> 'pending') then
    return new;
  end if;
  v_max := public.max_fee(new.item_price, new.currency);
  if v_max is not null and new.shopper_fee > v_max then
    raise exception 'Your fee can be up to % % on this item.', to_char(v_max, 'FM999999990.00'), new.currency;
  end if;
  return new;
end;
$$;

drop trigger if exists quotes_fee_limit on public.quotes;
create trigger quotes_fee_limit
  before insert or update on public.quotes
  for each row execute function public.check_fee_limit();
