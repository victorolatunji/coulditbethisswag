-- Receipts (HEIS, 24 Dec 2026). A shopper sends proof of what they paid
-- before a deal moves to Checked. Our team looks at it next to the quote
-- while the deal carries on. Clients never see it.
--   Store            live photo of the receipt
--   Online, private  the order or payment (screenshot or PDF), plus a live
--                    photo of the piece
-- Deals already past Sourcing when this runs don't need one.
--
-- "Signs" only point our team at something to look at. They prove nothing:
-- the live and edited ones come from the shopper's own phone.

create table public.deal_receipts (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  shopper_id uuid not null references public.shoppers (id) on delete cascade,
  bought text not null check (bought in ('store', 'online', 'private')),
  paid numeric(12, 2) not null check (paid > 0),
  currency text not null check (currency ~ '^[A-Z]{3}$'),
  -- each file: path, kind (receipt or piece), live, hash, etag, mark
  files jsonb not null,
  signs text[] not null default '{}', -- price, same_file, edited, not_live
  -- again: our team asked for another one
  status text not null default 'waiting' check (status in ('waiting', 'approved', 'again', 'strike')),
  note text check (char_length(note) <= 300), -- our team's, for the shopper
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
create index deal_receipts_deal_idx on public.deal_receipts (deal_id, created_at desc);
create index deal_receipts_open_idx on public.deal_receipts (status) where status in ('waiting', 'again');

alter table public.deal_receipts enable row level security;
revoke all on public.deal_receipts from public, anon, authenticated;
grant select on public.deal_receipts to authenticated;
create policy "receipts: own shopper and admin read" on public.deal_receipts
  for select to authenticated
  using (shopper_id = (select auth.uid()) or public.is_admin());

-- ------------------------------------------------------------------
-- The files: a private folder for each deal. Nobody can change or remove one.
-- ------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('receipts', 'receipts', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif', 'application/pdf'])
on conflict (id) do nothing;

create function public.is_deal_shopper(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (select 1 from public.deals where id = p_deal and shopper_id = (select auth.uid()));
$$;

create policy "receipts: shopper adds" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_deal_shopper(public.photo_deal(name)));
create policy "receipts: own shopper and admin see" on storage.objects
  for select to authenticated
  using (bucket_id = 'receipts' and (public.is_deal_shopper(public.photo_deal(name)) or public.is_admin()));

-- ------------------------------------------------------------------
-- No receipt, no Checked (an admin can still move a deal by hand)
-- ------------------------------------------------------------------
create function public.need_receipt()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.stage < 'checked' and new.stage >= 'checked' and not public.is_admin()
    and not exists (select 1 from public.deal_receipts where deal_id = new.id) then
    raise exception 'Send the receipt first. If you don''t see where, close the app and open it again.';
  end if;
  return new;
end;
$$;
create trigger deals_need_receipt before update of stage on public.deals
  for each row execute function public.need_receipt();

-- The shopper sends it: this also moves the deal to Checked. Again later
-- only when our team asked for another one.
create function public.send_receipt(p_deal uuid, p_bought text, p_paid numeric, p_currency text, p_files jsonb)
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

  insert into public.deal_receipts (deal_id, shopper_id, bought, paid, currency, files, signs)
  values (p_deal, d.shopper_id, p_bought, p_paid, p_currency, v_files, v_signs);
  if d.status = 'active' and d.stage = 'sourcing' then
    perform public.set_deal_stage(p_deal, 'checked');
  end if;
end;
$$;

-- admin: fine, ask for another, or a strike (it can be appealed like any other)
create function public.decide_receipt(p_id uuid, p_decision text, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.deal_receipts;
  d public.deals;
  v_note text := nullif(left(btrim(coalesce(p_note, '')), 300), '');
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_decision is null or p_decision not in ('approved', 'again', 'strike') then
    raise exception 'Pick an answer.';
  end if;
  select * into r from public.deal_receipts where id = p_id for update;
  if not found or r.status <> 'waiting' then
    raise exception 'Already decided';
  end if;
  if p_decision <> 'approved' and char_length(coalesce(v_note, '')) < 5 then
    raise exception 'Tell the shopper why.';
  end if;
  update public.deal_receipts set status = p_decision, note = v_note, decided_at = now() where id = p_id;
  select * into d from public.deals where id = r.deal_id;
  if p_decision = 'strike' then
    insert into public.chat_flags (deal_id, sender_id, original, reasons, status, decided_at)
    values (r.deal_id, r.shopper_id, 'Receipt for ' || left(d.title, 80) || ': ' || v_note, '{receipt}', 'strike', now());
    perform public.apply_strikes(r.shopper_id, 1);
  elsif p_decision = 'again' and d.status in ('active', 'completed') then
    perform public.queue_push(r.shopper_id, 'shopper', 'Send another receipt', left(d.title, 80) || ' · Open the deal to see why',
      '/shopper/chats/' || d.id, 'receipt-' || d.id, d.request_id, 'deals');
  end if;
end;
$$;

-- deals where our team is waiting for another receipt
create function public.receipts_wanted(p_shopper uuid)
returns bigint
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) from public.deals d
  where d.shopper_id = p_shopper and d.status in ('active', 'completed')
    and 'again' = (select r.status from public.deal_receipts r where r.deal_id = d.id order by r.created_at desc limit 1);
$$;

-- ------------------------------------------------------------------
-- Red numbers (as in the timers migration, plus receipts: to send again for
-- shoppers, to check for admins)
-- ------------------------------------------------------------------
create or replace function public.push_badge(p_user uuid, p_side text)
returns integer
language sql
stable
security definer
set search_path = ''
as $$
  select (public.unread_deals(p_user, p_side = 'shopper') + case when p_side = 'shopper' then
    (select count(*) from public.requests r
      where r.status in ('open', 'quoted') and r.shopper_id = p_user and r.client_id <> p_user
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = p_user))
    + public.receipts_wanted(p_user)
  else
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = p_user and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = p_user and r.status in ('open', 'quoted') and r.asked_at is not null)
  end)::integer;
$$;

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

  -- shopper side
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

revoke execute on function public.is_deal_shopper(uuid), public.need_receipt(), public.send_receipt(uuid, text, numeric, text, jsonb),
  public.decide_receipt(uuid, text, text), public.receipts_wanted(uuid) from public, anon, authenticated;
grant execute on function public.is_deal_shopper(uuid), public.send_receipt(uuid, text, numeric, text, jsonb), public.decide_receipt(uuid, text, text) to authenticated;
