-- From HEIS's tests, 26 Dec 2026.
-- When CouldItBeThis pays: the store, who to call and a link; and our shipping
-- label (file, courier, tracking) reaches the shopper before they ship.
-- The client sees everything they paid, next to a refund.
-- Every receipt is approved before the piece ships, at any price.

-- the limit stays a setting: raise it to let smaller pieces move on their own again
alter table public.payment_settings alter column receipt_from set default 0;
update public.payment_settings set receipt_from = 0;
update public.deals set reviewing = true where status = 'active' and stage = 'checked' and not reviewing and public.receipt_first(id);

alter table public.deal_buyers
  add column buy_call text check (char_length(buy_call) <= 120),
  add column buy_link text check (char_length(buy_link) <= 500 and buy_link ~* '^https?://'),
  -- the packed parcel, so our team can buy the right label
  add column pack_l numeric check (pack_l between 1 and 300), -- cm
  add column pack_w numeric check (pack_w between 1 and 300),
  add column pack_h numeric check (pack_h between 1 and 300),
  add column pack_kg numeric check (pack_kg between 0.01 and 70),
  add column pack_from text check (char_length(pack_from) <= 300),
  add column pack_at timestamptz,
  add column label_path text,
  add column label_courier text,
  add column label_tracking text,
  add column label_at timestamptz;

-- our label goes in the deal's own folder, where its shopper can read it
create policy "receipts: admin adds" on storage.objects for insert to authenticated
  with check (bucket_id = 'receipts' and public.is_admin() and public.photo_deal(name) is not null);

-- we ship with our own label on this deal, and it isn't there yet
create function public.label_missing(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.deals d join public.deal_buyers b on b.deal_id = d.id join public.payments p on p.deal_id = d.id and p.status = 'paid'
    where d.id = p_deal and d.status = 'active' and d.stage = 'checked' and b.buyer = 'company' and p.shipping > 0 and b.label_at is null);
$$;

-- ... and it's our turn: the shopper sent the parcel's size
create function public.needs_label(p_deal uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select public.label_missing(p_deal) and exists (select 1 from public.deal_buyers where deal_id = p_deal and pack_at is not null);
$$;

-- the shopper packed it: size, weight and where it ships from
create function public.send_parcel(p_deal uuid, p_l numeric, p_w numeric, p_h numeric, p_kg numeric, p_from text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_from text := btrim(coalesce(p_from, ''));
  v_new boolean;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.shopper_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if not public.label_missing(p_deal) or d.reviewing then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if coalesce(p_l, 0) not between 1 and 300 or coalesce(p_w, 0) not between 1 and 300 or coalesce(p_h, 0) not between 1 and 300 then
    raise exception 'Check the size: each side in cm, 1 to 300.';
  end if;
  if coalesce(p_kg, 0) not between 0.01 and 70 then
    raise exception 'Check the weight in kg, up to 70.';
  end if;
  if char_length(v_from) not between 10 and 300 then
    raise exception 'Add the full address it ships from.';
  end if;
  select pack_at is null into v_new from public.deal_buyers where deal_id = p_deal;
  update public.deal_buyers set pack_l = p_l, pack_w = p_w, pack_h = p_h, pack_kg = p_kg, pack_from = v_from, pack_at = now() where deal_id = p_deal;
  perform public.push_team(case when v_new then 'Send the shipping label' else 'Parcel details changed' end, left(d.title, 80), '/admin/deals/' || p_deal, 'label-' || p_deal);
end;
$$;

-- What the client paid in all, with our fees. Only for them.
create function public.my_payment(p_deal uuid)
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  select jsonb_build_object('status', p.status, 'total', p.total + coalesce(x.total, 0), 'service', p.service_fee + coalesce(x.service, 0),
    'abroad', p.international_fee + coalesce(x.abroad, 0))
  from public.payments p
  left join lateral (select sum(e.total) as total, sum(e.service_fee) as service, sum(e.international_fee) as abroad from public.payments e
    where e.extra_of = p.id and e.status in ('paid', 'refunded') and e.problem is null) x on true
  where p.deal_id = p_deal and p.client_id = (select auth.uid()) and p.status in ('held', 'paid', 'refunded')
  order by p.created_at desc limit 1;
$$;

-- Our team made the label: the shopper gets it, with the courier and the
-- number filled in. Until it ships our team can send a corrected one.
create function public.send_label(p_deal uuid, p_amount numeric, p_courier text, p_tracking text, p_path text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  b public.deal_buyers;
  p public.payments;
  v_courier text := regexp_replace(btrim(coalesce(p_courier, '')), '\s+', ' ', 'g');
  v_tracking text := upper(regexp_replace(coalesce(p_tracking, ''), '\s', '', 'g'));
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into d from public.deals where id = p_deal for update;
  select * into b from public.deal_buyers where deal_id = p_deal for update;
  select * into p from public.payments where deal_id = p_deal and status = 'paid';
  if b.buyer is distinct from 'company' or p.id is null or d.status <> 'active' or d.stage <> 'checked' then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if d.reviewing then
    raise exception 'Approve the receipt first.';
  end if;
  if b.pack_at is null then
    raise exception 'The shopper hasn''t sent the parcel''s size yet.';
  end if;
  if b.label is null and coalesce(p_amount, 0) <= 0 then
    raise exception 'Add what the label cost.';
  end if;
  if v_courier !~ '^[[:alpha:]][[:alpha:] &''-]{1,29}$' then
    raise exception 'Add the courier''s name, letters only.';
  end if;
  if v_tracking !~ '^[A-Z0-9-]{6,40}$' or v_tracking !~ '\d' then
    raise exception 'Check the tracking number: 6 to 40 letters and numbers.';
  end if;
  if public.photo_deal(p_path) is distinct from p_deal or not exists (
    select 1 from storage.objects where bucket_id = 'receipts' and name = p_path) then
    raise exception 'The label didn''t upload. Try again.';
  end if;
  if b.label is null then
    insert into public.money_log (kind, amount, payment_id, deal_id, test, note)
    values ('other', -p_amount, p.id, p_deal, coalesce(p.test, true), 'Shipping label');
  end if;
  update public.deal_buyers set label = coalesce(label, p_amount), label_path = p_path, label_courier = v_courier, label_tracking = v_tracking, label_at = now()
    where deal_id = p_deal;
  update public.deals set moved_at = now() where id = p_deal; -- the shopper's time starts now
  perform public.queue_push(d.shopper_id, 'shopper', 'Your shipping label is ready', left(d.title, 80) || ' · Print it and send the parcel',
    '/shopper/chats/' || d.id, 'label-' || d.id, d.request_id, 'deals');
  perform public.queue_deal_email(p_deal, 'shopper', 'label', p_deal || ':' || extract(epoch from now())::bigint,
    jsonb_build_object('courier', v_courier, 'tracking', v_tracking));
end;
$$;

-- the receipt is fine: the shopper packs it and tells us the size
create function public.ask_for_label()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.stage = 'checked' and new.status = 'active' and not new.reviewing and (old.stage <> 'checked' or old.reviewing) and public.label_missing(new.id) then
    perform public.queue_push(new.shopper_id, 'shopper', 'Pack it and send the size', left(new.title, 80) || ' · We need it for your shipping label',
      '/shopper/chats/' || new.id, 'label-' || new.id, new.request_id, 'deals');
  end if;
  return null;
exception when others then
  raise warning 'label: %', sqlerrm;
  return null;
end;
$$;
create trigger deals_ask_for_label after update of stage, reviewing on public.deals for each row execute function public.ask_for_label();

-- the store, who to call and the link, each on its own
drop function public.ask_to_pay(uuid, text, numeric);
create function public.ask_to_pay(p_deal uuid, p_where text, p_price numeric, p_call text default null, p_link text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  d public.deals;
  v_where text := btrim(coalesce(p_where, ''));
  v_call text := nullif(btrim(coalesce(p_call, '')), '');
  v_link text := nullif(btrim(coalesce(p_link, '')), '');
  v_quoted numeric;
begin
  select * into d from public.deals where id = p_deal for update;
  if d.id is null or d.shopper_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if d.status <> 'active' or d.stage <> 'sourcing' or not exists (
    select 1 from public.deal_buyers where deal_id = p_deal and buyer = 'company' and paid_at is null) then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  if char_length(v_where) not between 2 and 500 then
    raise exception 'Add the store''s name.';
  end if;
  if v_call is null and v_link is null then
    raise exception 'Add who to call, or a link, so we can pay the store.';
  end if;
  if char_length(v_call) > 120 then
    raise exception 'Keep who to call under 120 letters.';
  end if;
  if v_link is not null and (v_link !~* '^https?://\S+\.\S+$' or char_length(v_link) > 500) then
    raise exception 'Check the link.';
  end if;
  select item_price into v_quoted from public.quotes where id = d.quote_id;
  if p_price is null or p_price <= 0 then
    raise exception 'Add the price.';
  end if;
  if p_price > v_quoted then
    raise exception 'You quoted %. We can''t pay more than that.', public.cad(v_quoted);
  end if;
  update public.deal_buyers set asked_at = coalesce(asked_at, now()), buy_where = v_where, buy_call = v_call, buy_link = v_link, buy_price = p_price, refused_at = null, refused = null
    where deal_id = p_deal;
  perform public.push_team('Pay the store', left(d.title, 80) || ' · ' || public.cad(p_price), '/admin/deals/' || p_deal, 'buy-' || p_deal);
end;
$$;

-- ------------------------------------------------------------------
-- Changed functions
-- ------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.waiting_on_us(p_deal uuid)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select exists (
    select 1 from public.deals d join public.deal_receipts r on r.deal_id = d.id
    where d.id = p_deal and d.reviewing and r.status = 'waiting')
    or public.waiting_to_buy(p_deal) is not null
    or public.price_waiting(p_deal)
    or public.needs_label(p_deal);
$$;

CREATE OR REPLACE FUNCTION public.team_counts()
 RETURNS jsonb
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select jsonb_build_object(
    'reports',
    (select count(*) from public.deal_reports where status = 'open')
    + (select count(*) from public.chat_flags where status = 'open')
    + (select count(*) from public.strikes where appeal_status = 'open'),
    'reviews',
    (select count(*) from public.deals where status = 'active' and escalated_at is not null and escalation_done_at is null)
    + (select count(*) from public.requests where status = 'review')
    + (select count(distinct f.request_id) from public.request_flags f join public.requests r on r.id = f.request_id
        where f.status = 'open' and r.status in ('open', 'quoted', 'accepted')),
    -- people applying to be a shopper, and shoppers asking to be vetted
    'accounts',
    (select count(*) from public.shoppers where not vetted and vetting_applied_at is not null)
    + (select count(*) from public.shopper_applications where status = 'waiting'),
    -- deals that stopped moving, or with a receipt to check
    'stuck', (select count(*) from public.deals d where public.is_stuck(d)
      or exists (select 1 from public.deal_receipts r where r.deal_id = d.id and r.status = 'waiting' and d.status in ('active', 'completed'))
      or exists (select 1 from public.ship_receipts r where r.deal_id = d.id and r.status = 'waiting' and d.status in ('active', 'completed'))
      or exists (select 1 from public.money_moves m where m.deal_id = d.id and m.status = 'failed')
      or public.waiting_to_buy(d.id) is not null or (public.needs_label(d.id) and not d.reviewing)),
    'emails', (select count(*) from public.email_jobs where status = 'failed'),
    'support', (select count(*) from public.support_chats where waiting_since is not null)
  );
$$;

CREATE OR REPLACE FUNCTION public.ship_deal(p_deal uuid, p_courier text, p_tracking text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d public.deals;
  v_courier text := regexp_replace(btrim(coalesce(p_courier, '')), '\s+', ' ', 'g');
  v_tracking text := upper(regexp_replace(coalesce(p_tracking, ''), '\s', '', 'g'));
begin
  select * into d from public.deals where id = p_deal for update;
  if not found or (d.shopper_id <> (select auth.uid()) and not public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  if d.stage < 'shipped' and public.label_missing(p_deal) then
    raise exception 'Wait for our shipping label. We tell you when it''s ready.';
  end if;
  -- our own label already says who carries it
  if d.stage < 'shipped' then
    select coalesce(b.label_courier, v_courier), coalesce(b.label_tracking, v_tracking) into v_courier, v_tracking
      from public.deals x left join public.deal_buyers b on b.deal_id = x.id and b.buyer = 'company' where x.id = p_deal;
  end if;
  if v_courier !~ '^[[:alpha:]][[:alpha:] &''-]{1,29}$' then
    raise exception 'Add the courier''s name, letters only.';
  end if;
  if v_tracking !~ '^[A-Z0-9-]{6,40}$' or v_tracking !~ '\d' then
    raise exception 'Check the tracking number: 6 to 40 letters and numbers.';
  end if;

  if d.stage < 'shipped' then
    update public.deals set courier = v_courier, tracking = v_tracking where id = p_deal;
    perform public.set_deal_stage(p_deal, 'shipped');
    return;
  end if;
  if d.status <> 'active' or d.stage <> 'shipped' then
    raise exception 'Tracking can only be changed while it''s on its way.';
  end if;
  if d.courier is not distinct from v_courier and d.tracking is not distinct from v_tracking then
    return;
  end if;
  if d.tracking_edits >= 3 then
    raise exception 'Tracking was already changed 3 times. Tell your client in the chat.';
  end if;
  update public.deals set courier = v_courier, tracking = v_tracking, tracking_edits = tracking_edits + 1 where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Tracking updated: ' || v_courier || ', ' || v_tracking || '.');
  perform public.email_shipped(p_deal);
end;
$$;

CREATE OR REPLACE FUNCTION public.we_paid(p_deal uuid, p_what text, p_amount numeric)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $$
declare
  d public.deals;
  b public.deal_buyers;
  p public.payments;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into d from public.deals where id = p_deal for update;
  select * into b from public.deal_buyers where deal_id = p_deal for update;
  select * into p from public.payments where deal_id = p_deal and status = 'paid';
  if b.buyer is distinct from 'company' or p.id is null or d.status not in ('active', 'completed') then
    raise exception 'This deal has changed. Refresh the page.';
  end if;
  select q.item_price into p.item_price from public.quotes q where q.id = d.quote_id; -- with a new price, if there was one
  if p_amount is null or p_amount <= 0 then
    raise exception 'Add the amount.';
  end if;
  if p_what = 'item' then
    if b.paid_at is not null then
      raise exception 'Already marked as paid.';
    end if;
    if p_amount > p.item_price then
      raise exception 'The quote is %. Never pay a store more than that.', public.cad(p.item_price);
    end if;
    update public.deal_buyers set paid = p_amount, paid_at = now() where deal_id = p_deal;
    perform public.queue_push(d.shopper_id, 'shopper', 'We paid the store', left(d.title, 80) || ' · Get the piece, then send the receipt',
      '/shopper/chats/' || d.id, 'buy-' || d.id, d.request_id, 'deals');
    perform public.queue_deal_email(p_deal, 'shopper', 'store_paid', p_deal::text, jsonb_build_object('store', left(b.buy_where, 80), 'amount', public.cad(p_amount)));
  elsif p_what = 'label' then
    if b.label is not null then
      raise exception 'Already marked as paid.';
    end if;
    update public.deal_buyers set label = p_amount where deal_id = p_deal;
  else
    raise exception 'Pick one.';
  end if;
  insert into public.money_log (kind, amount, payment_id, deal_id, test, note)
  values ('other', -p_amount, p.id, p_deal, coalesce(p.test, true), case p_what when 'item' then 'Paid the store' else 'Shipping label' end);
end;
$$;

CREATE OR REPLACE FUNCTION public.reason_label(p_reason text)
 RETURNS text
 LANGUAGE sql
 IMMUTABLE
 SET search_path TO ''
AS $$
  select case p_reason
    when 'changed_mind' then 'Changed my mind'
    when 'found_elsewhere' then 'Found it elsewhere'
    when 'too_slow' then 'Taking too long'
    when 'cant_get' then 'The shopper can''t get it'
    when 'failed_auth' then 'Didn''t pass the shopper''s check'
    when 'price_changed' then 'The price changed'
    when 'lost' then 'Lost in shipping'
    when 'fake' then 'Fake'
    when 'not_as_described' then 'Not as described'
    when 'already_bought' then 'Already bought and can''t be returned'
    when 'already_checked' then 'Already checked and about to ship'
    else 'Other'
  end;
$$;

CREATE OR REPLACE FUNCTION public.email_current(j email_jobs)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $$
  select case
    when j.kind = 'team_reply' then false -- no longer sent
    when j.kind = 'team_unread' then exists (select 1 from public.team_waiting())
    when j.kind = 'chat_unread' then exists (
      select 1 from public.unread_chats() u where u.user_id = j.user_id and u.side = j.side and j.data -> 'deals' ? u.deal_id::text)
    when j.kind = 'request_ask' then exists (
      select 1 from public.requests r
      where r.id::text in (select jsonb_array_elements_text(j.data -> 'ids')) and r.status in ('open', 'quoted') and r.asked_at is not null)
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'cancel_ask', 'arrived_last', 'delivered', 'shipped', 'slow_check', 'price_ask', 'label', 'store_paid') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'arrived_last' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'delivered' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'label' then d.status = 'active' and d.stage = 'checked'
        when 'store_paid' then d.status = 'active' and d.stage = 'sourcing'
        when 'price_ask' then public.price_waiting(d.id)
        when 'slow_check' then d.status = 'active' and d.reviewing
        when 'shipped' then d.tracking is not distinct from (j.data ->> 'tracking')
        else d.status = 'active' and d.stage::text = j.data ->> 'stage' and d.cancel_requested_at is null
          and (d.escalated_at is null or d.escalation_done_at is not null)
      end)
    else true
  end;
$$;

revoke execute on function public.needs_label(uuid), public.label_missing(uuid), public.send_parcel(uuid, numeric, numeric, numeric, numeric, text), public.my_payment(uuid), public.send_label(uuid, numeric, text, text, text), public.ask_for_label(),
  public.ask_to_pay(uuid, text, numeric, text, text) from public, anon, authenticated;
grant execute on function public.my_payment(uuid), public.send_parcel(uuid, numeric, numeric, numeric, numeric, text), public.send_label(uuid, numeric, text, text, text), public.ask_to_pay(uuid, text, numeric, text, text) to authenticated;
