-- HEIS, 27 Dec 2026: the client sees the shopper's proof of a new price while
-- they decide. Receipts stay between the shopper and our team.
alter table public.price_proofs add column for_client boolean not null default true;
-- the ones sent so far were promised to our team only
update public.price_proofs set for_client = false;

create policy "price proofs: both sides read while it's asked" on public.price_proofs for select to authenticated
  using (for_client and public.is_deal_member(deal_id) and exists (
    select 1 from public.price_asks a where a.deal_id = price_proofs.deal_id and a.status = 'asked'));

-- the file itself, only that one: price_proofs has its own rule above
create policy "receipts: client sees a price proof" on storage.objects for select to authenticated
  using (bucket_id = 'receipts' and exists (select 1 from public.price_proofs x where x.path = name));
