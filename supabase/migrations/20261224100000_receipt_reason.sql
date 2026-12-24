-- Receipts: when the price paid is more than 5% off the quote, the form asks
-- the shopper to check it or say why (HEIS, 24 Dec 2026). It still goes
-- through, and our team sees the reason next to the flag.
alter table public.deal_receipts add column reason text check (char_length(reason) <= 200);

-- (same as in the receipts migration, plus the reason)
drop function public.send_receipt(uuid, text, numeric, text, jsonb);
create function public.send_receipt(p_deal uuid, p_bought text, p_paid numeric, p_currency text, p_files jsonb, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  q public.quotes;
  v_last text;
  v_files jsonb;
  v_signs text[] := '{}';
begin
  select * into d from public.deals where id = p_deal for update;
  if not found or d.shopper_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  select status into v_last from public.deal_receipts where deal_id = p_deal order by created_at desc limit 1;
  if d.status not in ('active', 'completed') then
    raise exception 'This deal is closed';
  end if;
  if v_last is distinct from 'again' and (d.stage <> 'sourcing' or v_last is not null) then
    raise exception '%', case when v_last is null then 'Move the deal to Sourcing first.' else 'You already sent the receipt.' end;
  end if;
  if p_bought is null or p_bought not in ('store', 'online', 'private') then
    raise exception 'Pick where you bought it.';
  end if;
  if p_paid is null or p_paid <= 0 or p_paid >= 1000000000 then
    raise exception 'Add the item price you paid.';
  end if;
  if p_currency is null or p_currency !~ '^[A-Z]{3}$' then
    raise exception 'Pick the currency.';
  end if;
  if jsonb_typeof(p_files) is distinct from 'array' or jsonb_array_length(p_files) not between 1 and 6 then
    raise exception 'Add 1 to 6 photos or files.';
  end if;

  -- only files really uploaded to this deal's folder, and only what we know
  select jsonb_agg(jsonb_build_object(
      'path', o.name, 'kind', f ->> 'kind', 'live', coalesce(f ->> 'live', '') = 'true',
      'hash', substring(f ->> 'hash' from '^[0-9a-f]{64}$'), 'etag', o.metadata ->> 'eTag', 'mark', left(f ->> 'mark', 40)))
    into v_files
    from jsonb_array_elements(p_files) f
    join storage.objects o on o.bucket_id = 'receipts' and o.name = f ->> 'path' and public.photo_deal(o.name) = p_deal
    where f ->> 'kind' in ('receipt', 'piece');
  if coalesce(jsonb_array_length(v_files), 0) <> jsonb_array_length(p_files) then
    raise exception 'A photo didn''t upload. Try again.';
  end if;
  if not v_files @> '[{"kind": "receipt"}]' then
    raise exception 'Add the receipt.';
  end if;
  if p_bought <> 'store' and not v_files @> '[{"kind": "piece"}]' then
    raise exception 'Add a photo of the piece.';
  end if;

  select * into q from public.quotes where id = d.quote_id;
  if p_currency = q.currency and abs(p_paid - q.item_price) > q.item_price * 0.05 then
    v_signs := v_signs || 'price'::text;
  end if;
  if exists (
    select 1 from public.deal_receipts r, jsonb_array_elements(r.files) old_f, jsonb_array_elements(v_files) f
    where r.deal_id <> p_deal and (old_f ->> 'hash' = f ->> 'hash' or old_f ->> 'etag' = f ->> 'etag')
  ) then
    v_signs := v_signs || 'same_file'::text;
  end if;
  if exists (select 1 from jsonb_array_elements(v_files) f where f ->> 'mark' <> '') then
    v_signs := v_signs || 'edited'::text;
  end if;
  if v_files @> jsonb_build_array(jsonb_build_object('kind', case when p_bought = 'store' then 'receipt' else 'piece' end, 'live', false)) then
    v_signs := v_signs || 'not_live'::text;
  end if;

  insert into public.deal_receipts (deal_id, shopper_id, bought, paid, currency, files, signs, reason)
  values (p_deal, d.shopper_id, p_bought, p_paid, p_currency, v_files, v_signs,
    case when 'price' = any (v_signs) then nullif(left(btrim(coalesce(p_reason, '')), 200), '') end);
  if d.status = 'active' and d.stage = 'sourcing' then
    perform public.set_deal_stage(p_deal, 'checked');
  end if;
end;
$$;

revoke execute on function public.send_receipt(uuid, text, numeric, text, jsonb, text) from public, anon, authenticated;
grant execute on function public.send_receipt(uuid, text, numeric, text, jsonb, text) to authenticated;
