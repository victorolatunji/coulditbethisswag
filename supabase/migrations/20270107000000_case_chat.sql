-- Case chat (HEIS, 28 Dec 2026). A problem after shipping opens a case, next
-- to the deal but with its own place:
--   One case, two chats: our team with the client, and our team with the
--   shopper. Neither can read the other's.
--   The shopper sees the client's reason and photos, never their words.
--   The rule picks who covers a refund: us once the shopper has the item
--   price, and when the parcel got lost. Otherwise what's on hold goes back.
--   A piece can have to come back first, with our label.
--   Only our team closes a case. The client can reopen it once, in 48 hours.
--   Fraud: the shopper owes the item price back and stays suspended until then.
-- A case is a row in deal_reports: a deal can now have more than one, but only
-- one open at a time.

-- ------------------------------------------------------------------
-- The case
-- ------------------------------------------------------------------
alter table public.deal_reports drop constraint deal_reports_deal_id_key;
create index deal_reports_deal_idx on public.deal_reports (deal_id, created_at desc);
create unique index deal_reports_one_open on public.deal_reports (deal_id) where status = 'open';

create sequence public.case_numbers start 1001;
revoke all on sequence public.case_numbers from public, anon, authenticated;
alter table public.deal_reports
  add column case_no bigint,
  add column return_state text check (return_state in ('waiting', 'back', 'skipped')), -- empty: it doesn't have to come back
  add column return_to text check (return_to in ('us', 'shopper')),
  add column return_label text,
  add column return_courier text check (char_length(return_courier) <= 40),
  add column return_tracking text check (char_length(return_tracking) <= 60),
  add column return_at timestamptz, -- when the label was sent
  add column reopened_at timestamptz,
  add column client_reopened boolean not null default false,
  add column before text, -- a reopened case: what we decided the first time
  add column fraud boolean not null default false;
update public.deal_reports r set case_no = x.n from (select o.id, nextval('public.case_numbers') as n from (select id from public.deal_reports order by created_at) o) x where x.id = r.id;
alter table public.deal_reports alter column case_no set default nextval('public.case_numbers'), alter column case_no set not null, add unique (case_no);

-- ------------------------------------------------------------------
-- Its two chats
-- ------------------------------------------------------------------
create table public.case_chats (
  id uuid primary key default gen_random_uuid(),
  report_id uuid not null references public.deal_reports (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  side text not null check (side in ('client', 'shopper')),
  waiting_since timestamptz, -- they wrote last and we haven't answered
  read_id bigint not null default 0,
  team_read_id bigint not null default 0,
  unique (report_id, side)
);
create index case_chats_user_idx on public.case_chats (user_id, side);

create table public.case_messages (
  id bigint generated always as identity primary key,
  chat_id uuid not null references public.case_chats (id) on delete cascade,
  from_team boolean not null default false,
  kind text not null default 'user' check (kind in ('user', 'system')),
  name text check (char_length(name) <= 40), -- who from our team wrote it
  body text not null default '' check (char_length(body) <= 2000),
  photos text[] not null default '{}' check (cardinality(photos) <= 5),
  created_at timestamptz not null default now(),
  check (body <> '' or cardinality(photos) > 0)
);
create index case_messages_chat_idx on public.case_messages (chat_id, id);

-- the name our team has in a case, changed in admin
create table public.team_settings (id boolean primary key default true check (id), case_name text not null default 'John Doe' check (char_length(case_name) between 2 and 40));
insert into public.team_settings default values;

-- what a shopper owes us back after fraud
create table public.shopper_debts (
  id uuid primary key default gen_random_uuid(),
  shopper_id uuid not null references public.shoppers (id) on delete cascade,
  deal_id uuid references public.deals (id) on delete set null,
  report_id uuid unique references public.deal_reports (id) on delete set null,
  amount numeric(12,2) not null check (amount > 0),
  created_at timestamptz not null default now(),
  settled_at timestamptz
);
create index shopper_debts_open_idx on public.shopper_debts (shopper_id) where settled_at is null;

alter table public.case_chats enable row level security;
alter table public.case_messages enable row level security;
alter table public.team_settings enable row level security;
alter table public.shopper_debts enable row level security;
revoke all on public.case_chats, public.case_messages, public.team_settings, public.shopper_debts from public, anon, authenticated;
grant select on public.case_chats, public.case_messages, public.team_settings, public.shopper_debts to authenticated;

create function public.is_my_case_chat(p_chat uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.case_chats where id = p_chat and user_id = (select auth.uid()));
$$;
revoke all on function public.is_my_case_chat(uuid) from public, anon;
grant execute on function public.is_my_case_chat(uuid) to authenticated;

create policy "case chats: own, admin" on public.case_chats
  for select to authenticated using (user_id = (select auth.uid()) or public.is_admin());
create policy "case messages: own, admin" on public.case_messages
  for select to authenticated using (public.is_my_case_chat(chat_id) or public.is_admin());
create policy "team settings: signed in" on public.team_settings
  for select to authenticated using (true);
create policy "debts: own, admin" on public.shopper_debts
  for select to authenticated using (shopper_id = (select auth.uid()) or public.is_admin());

alter publication supabase_realtime add table public.case_messages;

-- our return label: only the client who sends the piece back, and our team
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('case-labels', 'case-labels', false, 10485760, array['image/jpeg', 'image/png', 'image/webp', 'application/pdf'])
on conflict (id) do nothing;
create policy "case labels: admin adds" on storage.objects
  for insert to authenticated with check (bucket_id = 'case-labels' and public.is_admin());
create policy "case labels: the client and admin see" on storage.objects
  for select to authenticated using (bucket_id = 'case-labels' and (public.is_admin() or exists (
    select 1 from public.deal_reports r where r.return_label = name and r.client_id = (select auth.uid()))));

create function public.unread_cases(p_user uuid, p_side text)
returns bigint language sql stable security definer set search_path = ''
as $$
  select count(*) from public.case_messages m join public.case_chats c on c.id = m.chat_id
  where c.user_id = p_user and c.side = p_side and m.from_team and m.id > c.read_id;
$$;
revoke all on function public.unread_cases(uuid, text) from public, anon, authenticated;

create function public.owes_us(p_shopper uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.shopper_debts where shopper_id = p_shopper and settled_at is null);
$$;
revoke all on function public.owes_us(uuid) from public, anon, authenticated;

-- ------------------------------------------------------------------
-- Changed: the same as before, except the lines about cases
-- ------------------------------------------------------------------
-- the report that decided the money, now that a deal can have more than one
CREATE OR REPLACE FUNCTION public.plan_money(p_payment uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  p public.payments;
  xp public.payments; -- the difference paid for a new price
  yp public.payments;
  v_total numeric;
  v_price numeric;
  d public.deals;
  b public.deal_buyers;
  s public.payment_settings;
  m public.money_moves;
  rep public.deal_reports;
  v_mine boolean;    -- the shopper buys
  v_item numeric;    -- what the item cost, never above the quote. Empty: not known yet
  v_ship numeric;
  v_out numeric;     -- the shopper should have this in total. Empty: leave it as it is
  v_back numeric;    -- the client should get this back in total
  v_why text := 'end';
  v_back_why text := 'less';
  v_part numeric := 0;
  v_have numeric;
  v_left numeric;
  v_n numeric;
begin
  -- the deal first, then its payment: the same order as everywhere else
  perform 1 from public.deals x join public.payments y on y.deal_id = x.id where y.id = p_payment for update of x;
  select * into p from public.payments where id = p_payment for update;
  if p.id is null or p.status not in ('paid', 'refunded') or p.disputed is not null then
    return;
  end if;
  select * into s from public.payment_settings;
  select * into d from public.deals where id = p.deal_id;

  if d.id is null then
    if p.todo is distinct from 'refund' then
      return;
    end if;
    v_total := p.total;
    v_back := p.total; -- charged, but the quote was gone: no deal
    v_back_why := 'cancelled';
  else
    select * into xp from public.payments where extra_of = p.id and status in ('paid', 'refunded') and problem is null for update;
    v_total := p.total + coalesce(xp.total, 0);
    v_price := p.item_price + coalesce(xp.item_price, 0);
    select * into b from public.deal_buyers where deal_id = d.id;
    select * into rep from public.deal_reports where deal_id = d.id and status in ('refunded', 'part_refunded') order by resolved_at desc limit 1;
    v_mine := b.buyer is distinct from 'company';
    -- nothing counts before our team approved the receipt
    select case when v_mine then r.paid_cad else b.paid end into v_item
      from public.deal_receipts r where r.deal_id = d.id and r.status = 'approved' order by r.decided_at desc limit 1;
    v_ship := case when p.shipping = 0 then 0
      when v_mine then (select x.paid_cad from public.ship_receipts x where x.deal_id = d.id and x.status = 'approved')
      else b.label end;
    -- never above the quote. (least() skips an empty value, so it can't do this alone.)
    v_item := case when v_item > v_price then v_price else v_item end;
    v_ship := case when v_ship > p.shipping then p.shipping else v_ship end;

    if d.status = 'cancelled' then
      v_out := 0;
      v_back := v_total - case when p.keep_fee then coalesce((
        select -sum(l.amount) from public.money_log l where l.payment_id in (p.id, xp.id) and l.kind = 'stripe_fee'), 0) else 0 end;
      v_back_why := 'cancelled';
    elsif d.status = 'refunded' then
      v_out := case when v_mine and not coalesce(rep.shopper_covers, true) then coalesce(v_item, 0) + coalesce(v_ship, 0) else 0 end;
      v_back := v_total;
      v_back_why := 'refunded';
    elsif d.payout_hold or d.frozen_at is not null then
      return; -- our team is deciding
    elsif d.status = 'active' then
      if v_mine and v_item is not null and v_ship is not null and d.stage >= 'shipped' then
        v_out := v_item;
        v_why := 'item';
      end if;
    else -- finished
      if rep.status = 'part_refunded' then
        v_part := coalesce(rep.refund_amount, 0);
        v_back_why := 'part';
      end if;
      v_back := v_part;
      if v_item is not null and v_ship is not null then
        v_out := case when v_mine then v_item + v_ship else 0 end
          + round(p.shopper_fee * case when v_mine then s.shopper_share else s.company_share end, 2)
          - public.price_change(p.id) -- they raised the price
          - case when v_mine then 0 else b.ship_extra end; -- a dearer label they agreed to
        v_out := greatest(v_out - case when rep.shopper_covers then v_part else 0 end, 0);
        v_back := v_back + v_price - v_item + p.shipping - v_ship;
      elsif v_mine and v_item is not null then
        v_out := v_item; -- the rest waits for the shipping receipt
        v_why := 'item';
        if rep.shopper_covers and v_part > 0 then
          -- a part refund they cover: their fee goes first, what's missing comes off now
          v_out := greatest(least(v_item, v_item + round(p.shopper_fee * s.shopper_share, 2) - public.price_change(p.id) - v_part), 0);
        end if;
        if d.confirmed_at is null then
          -- finished without the client's own yes: nothing goes out before our
          -- team approved the shipping receipt. What was already sent stays.
          v_out := least(v_out, (select coalesce(sum(case kind when 'payout' then amount else -amount end), 0)
            from public.money_moves where payment_id in (p.id, xp.id) and kind in ('payout', 'take_back') and status <> 'dropped'));
        end if;
        if d.closed_at < now() - interval '3 days' then
          v_back := v_back + v_price - v_item; -- the client's difference on the item doesn't wait for shipping
        end if;
      end if;
    end if;
  end if;

  -- the client's side
  if v_back is not null then
    v_back := least(v_back, v_total);
    select coalesce(sum(amount), 0) into v_have from public.money_moves where payment_id in (p.id, xp.id) and kind = 'refund' and status <> 'dropped';
    v_left := v_back - v_have;
    -- from the main payment first, never more than was paid on each
    for yp in select * from public.payments where id in (p.id, xp.id) order by (id = p.id) desc loop
      v_n := least(v_left, yp.total - coalesce((select sum(m2.amount) from public.money_moves m2 where m2.payment_id = yp.id and m2.kind = 'refund' and m2.status <> 'dropped'), 0));
      continue when v_n <= 0;
      update public.money_moves set amount = amount + v_n, why = v_back_why
        where id = (select id from public.money_moves where payment_id = yp.id and kind = 'refund' and status = 'waiting' and tries = 0 limit 1);
      if not found then
        insert into public.money_moves (payment_id, deal_id, kind, why, amount, test)
        values (yp.id, d.id, 'refund', v_back_why, v_n, coalesce(p.test, true));
      end if;
      v_left := v_left - v_n;
    end loop;
    if p.todo = 'refund' then
      update public.payments set todo = null where id = p.id;
    end if;
  end if;

  -- the shopper's side
  if v_out is not null then
    select coalesce(sum(case kind when 'payout' then amount else -amount end), 0) into v_have
      from public.money_moves where payment_id in (p.id, xp.id) and kind in ('payout', 'take_back') and status <> 'dropped';
    -- shipping isn't known yet: only a part refund they cover comes off before that
    if v_out < v_have and d.status = 'completed' and (v_item is null or v_ship is null)
      and not (coalesce(rep.shopper_covers, false) and v_part > 0) then
      return;
    end if;
    if v_out > v_have then
      v_left := v_out - v_have;
      -- each payout comes out of one charge, so never more than that charge
      for yp in select * from public.payments where id in (p.id, xp.id) order by (id = p.id) desc loop
      v_n := least(v_left, yp.total - coalesce((select sum(case m2.kind when 'payout' then m2.amount else -m2.amount end) from public.money_moves m2
        where m2.payment_id = yp.id and m2.kind in ('payout', 'take_back') and m2.status <> 'dropped'), 0));
      continue when v_n <= 0;
      update public.money_moves set amount = amount + v_n, why = v_why
        where id = (select id from public.money_moves where payment_id = yp.id and kind = 'payout' and status = 'waiting' and tries = 0 limit 1);
      if not found then
        insert into public.money_moves (payment_id, deal_id, kind, why, amount, test)
        values (yp.id, d.id, 'payout', v_why, v_n, coalesce(p.test, true));
      end if;
      v_left := v_left - v_n;
      end loop;
    elsif v_out < v_have then
      v_left := v_have - v_out;
      -- first what hasn't been sent yet, then back from the newest payout
      for m in select * from public.money_moves where payment_id in (p.id, xp.id) and kind = 'payout' and status in ('waiting', 'sent')
        order by (status = 'waiting' and tries = 0) desc, created_at desc
      loop
        exit when v_left <= 0;
        if m.status = 'waiting' and m.tries = 0 then
          v_n := least(v_left, m.amount);
          if v_n = m.amount then
            update public.money_moves set status = 'dropped' where id = m.id;
          else
            update public.money_moves set amount = amount - v_n where id = m.id;
          end if;
        else
          v_n := least(v_left, m.amount - coalesce((
            select sum(x.amount) from public.money_moves x where x.of = m.id and x.status <> 'dropped'), 0));
          if v_n > 0 then
            insert into public.money_moves (payment_id, deal_id, kind, why, amount, of, test)
            values (m.payment_id, d.id, 'take_back', case when d.status = 'completed' then 'part' else d.status::text end, v_n, m.id, m.test);
          end if;
        end if;
        v_left := v_left - greatest(v_n, 0);
      end loop;
    end if;
  end if;
end;
$function$;

-- the client can still reopen a case: what the shopper hasn't been paid yet waits
-- those 48 hours. Refunds don't wait. The same rules as reopen_case.
create function public.may_reopen(p_deal uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (
    select 1 from public.deal_reports r join public.deals d on d.id = r.deal_id
    where r.deal_id = p_deal and not r.client_reopened and r.resolved_at > now() - interval '48 hours'
      and ((r.status = 'rejected' and d.status = 'active') or (r.status = 'part_refunded' and d.status = 'completed')));
$$;
revoke all on function public.may_reopen(uuid) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.due_moves(p_test boolean)
 RETURNS SETOF uuid
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select m.id from public.money_moves m
  join public.payments p on p.id = m.payment_id
  left join public.deals d on d.id = m.deal_id
  where m.status = 'waiting' and m.next_at <= now() and m.test = p_test and p.disputed is null
    -- the same rules as take_move
    and (m.kind <> 'payout' or (
      not (coalesce(d.payout_hold, false) or (d.frozen_at is not null and d.status in ('active', 'completed')))
      and not public.may_reopen(d.id)
      and exists (select 1 from public.payout_accounts a where a.shopper_id = d.shopper_id and a.test = m.test and a.status = 'ready' and a.account_id is not null)))
    and (m.kind <> 'take_back' or exists (select 1 from public.money_moves o where o.id = m.of and o.status = 'sent'))
  order by case m.kind when 'payout' then 1 when 'take_back' then 2 else 3 end, m.next_at
  limit 30;
$function$;

CREATE OR REPLACE FUNCTION public.take_move(p_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  m public.money_moves;
  p public.payments;
  d public.deals;
  v_of public.money_moves;
  v_account text;
begin
  select y.* into p from public.payments y join public.money_moves x on x.payment_id = y.id where x.id = p_id;
  select * into d from public.deals where id = (select deal_id from public.money_moves where id = p_id) for update; -- the deal first, as everywhere
  select * into p from public.payments where id = p.id for update;
  select * into m from public.money_moves where id = p_id for update;
  if m.id is null or m.status <> 'waiting' or m.next_at > now() or p.disputed is not null then
    return null;
  end if;
  if m.kind = 'payout' then
    select account_id into v_account from public.payout_accounts where shopper_id = d.shopper_id and test = m.test and status = 'ready';
    if v_account is null or d.payout_hold or public.may_reopen(d.id) or (d.frozen_at is not null and d.status in ('active', 'completed')) then
      return null; -- no bank details yet, our team is deciding, or the client can still reopen the case
    end if;
  elsif m.kind = 'take_back' then
    select * into v_of from public.money_moves where id = m.of;
    if v_of.status <> 'sent' then
      return null;
    end if;
  end if;
  update public.money_moves
    set tries = tries + 1, next_at = now() + least(interval '10 minutes' * power(2, least(tries, 8)), interval '1 day')
    where id = p_id;
  return jsonb_build_object('id', m.id, 'kind', m.kind, 'cents', round(m.amount * 100)::bigint, 'tries', m.tries, 'payment', p.id, 'deal', d.id,
    'title', d.title, 'intent', p.intent_id, 'account', v_account, 'transfer', v_of.stripe_id,
    'charge', (select l.stripe_id from public.money_log l where l.payment_id = p.id and l.kind = 'charge'));
end;
$function$;

-- after a decision the client has 48 hours before the deal finishes by itself
CREATE OR REPLACE FUNCTION public.auto_finish_deals()
 RETURNS integer
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_deal record;
  v_count integer := 0;
begin
  for v_deal in
    select id, luxury from public.deals
    where status = 'active'
      and stage = 'delivered'
      and not payout_hold
      and not exists (select 1 from public.deal_reports r where r.deal_id = deals.id and r.resolved_at > now() - interval '48 hours')
      and delivered_at < now() - case when luxury then interval '7 days' else interval '3 days' end
    for update skip locked
  loop
    insert into public.messages (deal_id, sender_id, kind, body)
    values (v_deal.id, null, 'system', 'Deal finished automatically ' || case when v_deal.luxury then 7 else 3 end || ' days after delivery.');
    update public.deals
      set status = 'completed', end_reason = 'completed', closed_at = now()
      where id = v_deal.id;
    perform public.email_both(v_deal.id, 'finished');
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$function$;

-- no "finishes within a day" in those 48 hours either
CREATE OR REPLACE FUNCTION public.last_reminders()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  d record;
begin
  for d in
    select id, moved_at from public.deals
    where status = 'active' and stage = 'accepted' and moved_at < now() - interval '2 days'
      and cancel_requested_at is null and not luxury and frozen_at is null
  loop
    if public.queue_deal_email(d.id, 'shopper', 'start_last', d.id || ':' || extract(epoch from d.moved_at)::bigint) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: the shopper has about a day to start, or this deal is cancelled.');
    end if;
  end loop;
  for d in
    select id, pay_state from public.deals
    where status = 'active' and stage = 'delivered' and not payout_hold
      and not exists (select 1 from public.deal_reports r where r.deal_id = deals.id and r.resolved_at > now() - interval '48 hours')
      and delivered_at < now() - case when luxury then interval '6 days' else interval '2 days' end
      and delivered_at > now() - case when luxury then interval '166 hours' else interval '70 hours' end
      and coalesce(public.is_daytime(client_id), true)
  loop
    if public.queue_deal_email(d.id, 'client', 'arrived_last', d.id::text, jsonb_build_object('paid', d.pay_state = 'paid')) then
      insert into public.messages (deal_id, sender_id, kind, body)
      values (d.id, null, 'system', 'Last reminder: tap "Confirm delivery and rate shopper", or report a problem. This deal finishes by itself within a day.');
    end if;
  end loop;
end;
$function$;

-- the case has its own alerts, so its line in the deal chat has none
CREATE OR REPLACE FUNCTION public.push_on_message()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_deal public.deals;
  v_by uuid := coalesce(new.sender_id, auth.uid());
  v_chat boolean := new.kind = 'user';
  v_item text;
  v_shopper text;
  v_shopper_face text;
  v_client text;
  v_client_face text;
  v_title text;
  v_body text; -- for the client
  v_tag text;
  v_only text := ''; -- the one side this is for, if it is
begin
  -- the reminder about contact details comes with a message that already alerts
  if not v_chat and (new.body like 'Keep chats and payments in the app%' or new.body like 'Case %') then
    return null;
  end if;
  select * into v_deal from public.deals where id = new.deal_id;
  select left(s.name, 40), s.photo_url into v_shopper, v_shopper_face from public.shoppers s where s.id = v_deal.shopper_id;
  select left(nullif(trim(p.display_name), ''), 40), p.avatar_url into v_client, v_client_face from public.profiles p where p.id = v_deal.client_id;
  v_shopper := coalesce(v_shopper, 'Your shopper');
  v_client := coalesce(v_client, 'Your client');
  v_item := left(v_deal.title, 80);
  v_tag := case when v_chat then 'chat-' else 'order-' end || v_deal.id;
  v_title := case when new.body like 'The deal is now: Checking%' then 'Checking'
                  when new.body like 'The deal is now:%' then initcap(v_deal.stage::text)
                  when new.body like 'Deal finished%' then 'Deal finished'
                  when new.body like 'Deal cancelled%' then 'Deal cancelled'
                  when new.body like 'Tracking updated%' then 'Tracking updated'
                  when not v_chat and new.body like 'No answer to the cancel request%' then 'Our team decides the cancel'
                  when new.body like 'Last reminder%' then case when v_deal.stage = 'accepted' then 'Last day to start' else 'Last day to check it' end
                  when not v_chat and new.body like 'New price asked%' then 'New price to answer'
                  when not v_chat and new.body like 'New price accepted%' then 'New price accepted'
                  when not v_chat and new.body like 'The client asked to cancel%' then v_client || ' asked to cancel'
                  when not v_chat and (new.body like 'The shopper declined the cancel request%' or new.body like 'Cancel declined%') then 'Cancel declined'
                  else 'Deal update' end;
  if not v_chat and (new.body like 'Quote accepted%' or new.body like 'New price accepted%') then
    v_only := 'shopper'; -- the client just did it themselves
  elsif not v_chat and new.body like 'Last reminder%' then
    v_only := case when v_deal.stage = 'accepted' then 'shopper' else 'client' end;
  end if;

  if v_deal.client_id is distinct from v_by and v_only <> 'shopper' then
    v_body := v_item || ' · with ' || v_shopper;
    if not v_chat and new.body like 'The deal is now:%' then
      v_body := v_item || case v_deal.stage::text
        when 'sourcing' then ' · ' || v_shopper || ' is on it. Checking next.'
        when 'checked' then case
          when v_deal.reviewing then ' · Our team is reviewing the item. Shipping next.'
          when new.body like '%Review done%' then ' · Review done. Shipping next.'
          else ' · Checked by ' || v_shopper || '. Shipping next.' end
        when 'shipped' then ' · On its way to you.'
        when 'delivered' then ' · Has it arrived? Confirm delivery ' || case when v_deal.pay_state = 'paid' then 'so your shopper gets paid.' else 'and rate shopper.' end
        else '' end;
    elsif not v_chat and new.body like 'New price asked%' then
      v_body := v_item || ' · Accept it, or get a full refund';
    elsif not v_chat and new.body like 'Cancel declined%' then
      v_body := v_item || ' · Already bought, so the deal carries on.' || case when v_deal.escalated_at is null then ' You can ask our team to review it.' else '' end;
    elsif not v_chat and new.body like 'The shopper declined the cancel request%' then
      v_body := v_item || ' · Open the chat to see why. The deal carries on.';
    elsif v_only = 'client' then
      v_body := v_item || ' · Confirm delivery' || case when v_deal.pay_state = 'paid' then ' so your shopper gets paid' else ' and rate shopper' end || ', or report a problem';
    end if;
    perform public.queue_push(v_deal.client_id, 'client',
      case when v_chat then v_shopper || ' sent a message' else v_title end,
      case when v_chat then 'Your shopper · ' || v_item else v_body end,
      '/chats/' || v_deal.id || case when not v_chat and (new.body like 'The deal is now: Delivered%' or v_only = 'client') then '?confirm=1' else '' end, v_tag, v_deal.request_id, case when v_chat then 'messages' else 'quotes' end, v_shopper_face);
  end if;

  if v_deal.shopper_id is distinct from v_by and v_only <> 'client' then
    perform public.queue_push(v_deal.shopper_id, 'shopper',
      case when v_chat then v_client || ' sent a message'
           when new.body like 'Quote accepted%' then v_client || ' accepted your quote'
           else v_title end,
      case when v_chat then 'Your client · ' || v_item
           when new.body like 'Quote accepted%' then v_item
           when new.body like 'New price accepted%' then v_item || ' · You can carry on'
           when not v_chat and new.body like 'The client asked to cancel%' and public.can_prove_bought(v_deal.id) then v_item || ' · Already bought it? Send your receipt now.'
           when v_only = 'shopper' then v_item || ' · Move it to Sourcing, or it''s cancelled'
           else v_item || ' · with ' || v_client end,
      '/shopper/chats/' || v_deal.id || case when not v_chat and new.body like 'The client asked to cancel%' and public.can_prove_bought(v_deal.id) then '?receipt=1' else '' end, v_tag, v_deal.request_id, 'deals', v_client_face);
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.email_ended()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_kind text := case when new.status = 'completed' then 'done' else 'ended' end;
  v_more jsonb := jsonb_build_object(
    'by', case auth.uid() when new.client_id then 'client' when new.shopper_id then 'shopper' else 'admin' end,
    'reason', new.end_reason,
    'agreed', old.cancel_requested_at is not null and auth.uid() = new.shopper_id,
    'reviewed', old.payout_hold,
    'case', case when old.payout_hold then (select r.id from public.deal_reports r where r.deal_id = new.id order by r.resolved_at desc nulls last limit 1) end,
    'fee', new.status = 'cancelled' and public.client_covers_fee(old, new.end_reason, new.ended_by is not null));
begin
  if auth.uid() is null then
    return null;
  end if;
  if v_kind = 'done' or auth.uid() is distinct from new.client_id then
    perform public.queue_deal_email(new.id, 'client', v_kind, new.id::text, v_more);
  end if;
  perform public.queue_deal_email(new.id, 'shopper', v_kind, new.id::text, v_more);
  return null;
exception when others then
  raise warning 'email: %', sqlerrm; -- never stop the ending itself
  return null;
end;
$function$;

CREATE OR REPLACE FUNCTION public.email_current(j email_jobs)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case
    when j.kind = 'team_reply' then false -- no longer sent
    when j.kind = 'case_return' then exists (select 1 from public.deal_reports r where r.id::text = j.data ->> 'case' and r.return_state = 'waiting')
    when j.kind = 'case_closed' then exists (select 1 from public.deal_reports r where r.id::text = j.data ->> 'case' and r.status = 'rejected')
    when j.kind = 'case_reply' then exists (
      select 1 from public.case_chats c join public.case_messages m on m.chat_id = c.id
      where c.report_id::text = j.data ->> 'case' and c.side = j.side and m.from_team and (m.kind = 'user' or c.side = 'shopper') and m.id > c.read_id)
    when j.kind = 'team_unread' then exists (select 1 from public.team_waiting())
    when j.kind = 'chat_unread' then exists (
      select 1 from public.unread_chats() u where u.user_id = j.user_id and u.side = j.side and j.data -> 'deals' ? u.deal_id::text)
    when j.kind = 'request_ask' then exists (
      select 1 from public.requests r
      where r.id::text in (select jsonb_array_elements_text(j.data -> 'ids')) and r.status in ('open', 'quoted') and r.asked_at is not null)
    when j.kind in ('start_last', 'stuck', 'admin_stuck', 'mark_delivered', 'has_arrived', 'cancel_ask', 'arrived_last', 'delivered', 'shipped', 'slow_check', 'price_ask', 'label', 'store_paid', 'label_extra') then exists (
      select 1 from public.deals d
      where d.id = j.deal_id and case j.kind
        when 'start_last' then d.status = 'active' and d.stage = 'accepted'
        when 'cancel_ask' then d.status = 'active' and d.cancel_requested_at is not null
        when 'has_arrived' then d.status = 'active' and d.stage = 'shipped' and not d.payout_hold
        when 'mark_delivered' then d.status = 'active' and d.stage = 'shipped' and not d.payout_hold
        when 'arrived_last' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'delivered' then d.status = 'active' and d.stage = 'delivered' and not d.payout_hold
        when 'label' then d.status = 'active' and d.stage = 'checked'
        when 'label_extra' then exists (select 1 from public.deal_buyers b where b.deal_id = d.id and b.extra_state = 'asked')
        when 'store_paid' then d.status = 'active' and d.stage = 'sourcing'
        when 'price_ask' then public.price_waiting(d.id)
        when 'slow_check' then d.status = 'active' and d.reviewing
        when 'shipped' then d.tracking is not distinct from (j.data ->> 'tracking')
        else d.status = 'active' and d.stage::text = j.data ->> 'stage' and d.cancel_requested_at is null
          and (d.escalated_at is null or d.escalation_done_at is not null)
      end)
    else true
  end;
$function$;

CREATE OR REPLACE FUNCTION public.badge_counts()
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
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
    + (select count(*) from public.requests r where r.client_id = v_me
        and (r.status = 'declined' or (r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))))
    + public.unread_deals(v_me, false),
    'team', public.unread_team(v_me, 'client'),
    'cases', public.unread_cases(v_me, 'client'),
    'me', public.unread_team(v_me, 'client') + public.strike_waiting(v_me, 'client') + public.unread_cases(v_me, 'client') -- what the Profile menu shows
  );

  -- shopper side: deals still running stay on the Deals menu until they end,
  -- and finished ones that still need a receipt
  if exists (select 1 from public.shoppers s where s.id = v_me) then
    v_out := v_out || jsonb_build_object(
      'live', (select count(*) from public.deals d where d.shopper_id = v_me and d.status = 'active')
        + (select count(*) from public.receipts_needed(v_me) n join public.deals d on d.id = n.deal_id where d.status = 'completed'),
      'deals', public.unread_deals(v_me, true) + public.receipts_wanted(v_me),
      'team_shop', public.unread_team(v_me, 'shopper'),
      'cases_shop', public.unread_cases(v_me, 'shopper'),
      'me_shop', public.unread_team(v_me, 'shopper') + public.strike_waiting(v_me, 'shopper') + public.unread_cases(v_me, 'shopper')
    );
  end if;

  if exists (select 1 from public.shoppers s where s.id = v_me and not s.suspended and not s.quoting_paused) then
    v_out := v_out || jsonb_build_object(
      'requests',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.client_id <> v_me
          and (r.shopper_id is null or r.shopper_id = v_me)
          and not exists (select 1 from public.cleared_requests c where c.request_id = r.id and c.shopper_id = v_me)
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me and q.status <> 'withdrawn')),
      -- requests sent to me personally that I haven't quoted yet
      'for_me',
      (select count(*) from public.requests r
        where r.status in ('open', 'quoted')
          and r.shopper_id = v_me
          and r.turned_down_at is null
          and r.client_id <> v_me
          and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me and q.status <> 'withdrawn'))
    );
  end if;

  if public.is_admin() then
    v_out := v_out || public.team_counts();
    v_out := v_out || jsonb_build_object('reports', (v_out ->> 'reports')::bigint + (select count(*) from public.deals where frozen_at is not null));
  end if;
  return v_out;
end;
$function$;

CREATE OR REPLACE FUNCTION public.push_badge(p_user uuid, p_side text)
 RETURNS integer
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select case when p_side = 'own' then
    (select coalesce(sum(value::bigint), 0) from jsonb_each_text(public.team_counts()))
  else public.unread_deals(p_user, p_side = 'shopper') + public.unread_team(p_user, p_side) + public.strike_waiting(p_user, p_side) + public.unread_cases(p_user, p_side) + case when p_side = 'shopper' then
    (select count(*) from public.requests r
      where r.status in ('open', 'quoted') and r.shopper_id = p_user and r.client_id <> p_user
        and r.turned_down_at is null
        and exists (select 1 from public.shoppers s where s.id = p_user and not s.suspended and not s.quoting_paused)
        and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = p_user and q.status <> 'withdrawn'))
    + public.receipts_wanted(p_user)
  else
    (select count(*) from public.quotes q join public.requests r on r.id = q.request_id
      where r.client_id = p_user and r.status in ('open', 'quoted') and q.status = 'pending')
    + (select count(*) from public.requests r where r.client_id = p_user
        and (r.status = 'declined' or (r.status in ('open', 'quoted') and (r.asked_at is not null or r.turned_down_at is not null))))
  end end::integer;
$function$;

-- they owe us for a piece: no way back in before that's settled
CREATE OR REPLACE FUNCTION public.lift_suspension(p_user uuid, p_side text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_side = 'shopper' and public.owes_us(p_user) then
    raise exception 'They still owe us for a case. Mark it as paid back first.';
  end if;
  if p_side = 'shopper' then
    perform public.lock_deals(p_user);
    update public.shoppers set suspended = false, quoting_paused = false, paused_until = null, was_vetted = null where id = p_user and suspended;
  else
    update public.client_limits set suspended = false, paused_until = null where user_id = p_user and suspended;
  end if;
  if not found then
    raise exception 'Already lifted';
  end if;
  -- with 3 they'd have no way to get another: the oldest drops off
  perform public.drop_oldest_strike(p_user, p_side);
  if p_side = 'shopper' then
    update public.shoppers set strikes = public.count_strikes(p_user, p_side) where id = p_user;
    perform public.unfreeze_deals(p_user);
  else
    update public.client_limits set strikes = public.count_strikes(p_user, p_side) where user_id = p_user;
  end if;
  perform public.queue_email(p_user, p_side, 'account_open', 'account_open:' || p_side || ':' || p_user || ':' || extract(epoch from now())::bigint, null, '{}');
  perform public.queue_push(p_user, p_side, 'Your account is open again', case when p_side = 'shopper' then 'You can send quotes.' else 'You can send requests.' end,
    case when p_side = 'shopper' then '/shopper' else '/me' end, 'strike', null, case when p_side = 'shopper' then 'deals' else 'messages' end);
end;
$function$;

CREATE OR REPLACE FUNCTION public.remove_strike(p_strike uuid)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  k public.strikes;
  v_n integer;
  v_stay boolean;
  v_was boolean;
begin
  select * into k from public.strikes where id = p_strike;
  perform 1 from public.profiles where id = k.user_id for no key update;
  if k.side = 'shopper' then
    perform public.lock_deals(k.user_id);
  end if;
  update public.strikes set status = 'removed', ended_at = now() where id = p_strike and status <> 'removed';
  if not found then
    return;
  end if;
  v_n := public.count_strikes(k.user_id, k.side);
  v_stay := v_n >= 3 or exists (select 1 from public.strikes where user_id = k.user_id and side = k.side and status = 'active' and fraud);
  if k.side = 'shopper' then
    v_stay := v_stay or public.owes_us(k.user_id);
    select suspended into v_was from public.shoppers where id = k.user_id;
    update public.shoppers set strikes = v_n, quoting_paused = false, paused_until = null, suspended = suspended and v_stay where id = k.user_id;
    if v_was and not v_stay then
      -- it was a mistake: the badge comes back too
      update public.shoppers set vetted = vetted or coalesce(was_vetted, false), was_vetted = null where id = k.user_id;
      perform public.unfreeze_deals(k.user_id);
    end if;
  else
    update public.client_limits set strikes = v_n, paused_until = null, suspended = suspended and v_stay where user_id = k.user_id;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.run_deal_timers()
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  begin perform public.last_reminders(); exception when others then raise warning 'last_reminders: %', sqlerrm; end;
  begin perform public.cancel_unstarted(); exception when others then raise warning 'cancel_unstarted: %', sqlerrm; end;
  begin perform public.deal_nudges(); exception when others then raise warning 'deal_nudges: %', sqlerrm; end;
  begin perform public.money_nudges(); exception when others then raise warning 'money_nudges: %', sqlerrm; end;
  begin perform public.case_nudges(); exception when others then raise warning 'case_nudges: %', sqlerrm; end;
  begin perform public.request_timers(); exception when others then raise warning 'request_timers: %', sqlerrm; end;
  begin perform public.retry_emails(); exception when others then raise warning 'retry_emails: %', sqlerrm; end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.can_add_report_photo(p_name text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select exists (
    select 1 from public.deals d
    where d.id = public.photo_deal(p_name)
      and d.client_id = (select auth.uid())
      and d.stage >= 'shipped'
      and d.status = 'active' and not d.payout_hold
  );
$function$;

-- the report no longer leaves a line in the general team chat: it has its own
drop trigger reports_note on public.deal_reports;
drop function public.note_report();

-- ------------------------------------------------------------------
-- Writing in a case
-- ------------------------------------------------------------------
-- a line from the app, in one side's chat. It alerts them unless it's quiet.
create function public.case_line(p_report uuid, p_side text, p_body text, p_title text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  c public.case_chats;
  d public.deals;
  v_no bigint;
begin
  select * into c from public.case_chats where report_id = p_report and side = p_side;
  if c.id is null then
    return;
  end if;
  insert into public.case_messages (chat_id, from_team, kind, body) values (c.id, true, 'system', p_body);
  if p_title is null then
    return;
  end if;
  select x.* into d from public.deals x join public.deal_reports r on r.deal_id = x.id where r.id = p_report;
  select case_no into v_no from public.deal_reports where id = p_report;
  perform public.queue_push(c.user_id, p_side, p_title, 'Case ' || v_no || ' · ' || left(d.title, 80),
    case when p_side = 'shopper' then '/shopper' else '' end || '/cases/' || p_report, 'case-' || p_report, d.request_id, 'team');
end;
$$;
revoke all on function public.case_line(uuid, text, text, text) from public, anon, authenticated;

create function public.case_send(p_report uuid, p_body text, p_photos text[] default '{}')
returns public.case_messages language plpgsql security definer set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_body text := btrim(coalesce(p_body, ''));
  v_photos text[];
  c public.case_chats;
  r public.deal_reports;
  v_out public.case_messages;
  v_name text;
  v_face text;
begin
  select * into c from public.case_chats where report_id = p_report and user_id = v_me for update;
  if v_me is null or c.id is null then
    raise exception 'Not allowed';
  end if;
  select * into r from public.deal_reports where id = p_report;
  if r.status <> 'open' then
    raise exception 'This case is closed.';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'That message is too long.';
  end if;
  v_photos := public.check_support_photos(v_me, p_photos);
  if v_body = '' and cardinality(v_photos) = 0 then
    raise exception 'Write a message first.';
  end if;
  if (select count(*) from public.case_messages where chat_id = c.id and not from_team and created_at > now() - interval '10 minutes') >= 30 then
    raise exception 'That''s a lot of messages. Try again in a few minutes.';
  end if;
  insert into public.case_messages (chat_id, body, photos) values (c.id, v_body, v_photos) returning * into v_out;
  update public.case_chats set waiting_since = coalesce(waiting_since, now()), read_id = v_out.id where id = c.id;
  begin
    if c.side = 'shopper' then
      select left(name, 40), photo_url into v_name, v_face from public.shoppers where id = v_me;
    else
      select left(nullif(btrim(display_name), ''), 40), avatar_url into v_name, v_face from public.profiles where id = v_me;
    end if;
    perform public.queue_push(a.id, 'own', coalesce(v_name, 'Someone') || ' wrote in case ' || r.case_no,
        initcap(c.side) || coalesce(' · ' || (select left(title, 80) from public.deals where id = r.deal_id), ''),
        '/admin/reports/' || p_report || '?chat=' || c.side, 'case-' || c.id, null, 'team', v_face)
      from public.profiles a where a.role = 'admin';
  exception when others then
    raise warning 'push: %', sqlerrm; -- never stop the message itself
  end;
  return v_out;
end;
$$;

create function public.case_reply(p_report uuid, p_side text, p_body text, p_photos text[] default '{}')
returns public.case_messages language plpgsql security definer set search_path = ''
as $$
declare
  v_body text := btrim(coalesce(p_body, ''));
  v_photos text[];
  c public.case_chats;
  r public.deal_reports;
  v_name text;
  v_out public.case_messages;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into c from public.case_chats where report_id = p_report and side = p_side for update;
  if c.id is null then
    raise exception 'This chat is gone.';
  end if;
  select * into r from public.deal_reports where id = p_report;
  if r.status <> 'open' then
    raise exception 'This case is closed. Reopen it to write.';
  end if;
  if char_length(v_body) > 2000 then
    raise exception 'That message is too long.';
  end if;
  v_photos := public.check_support_photos(c.user_id, p_photos);
  if v_body = '' and cardinality(v_photos) = 0 then
    raise exception 'Write a message first.';
  end if;
  select case_name into v_name from public.team_settings;
  insert into public.case_messages (chat_id, from_team, name, body, photos) values (c.id, true, v_name, v_body, v_photos) returning * into v_out;
  update public.case_chats set waiting_since = null, team_read_id = v_out.id where id = c.id;
  perform public.queue_push(c.user_id, c.side, v_name || ' from CouldItBeThis replied',
    'Case ' || r.case_no || ' · ' || (select left(title, 80) from public.deals where id = r.deal_id),
    case when c.side = 'shopper' then '/shopper' else '' end || '/cases/' || p_report, 'case-' || p_report, null, 'team');
  return v_out;
end;
$$;

-- opened by the person (their own chat), or by our team (`p_side`)
create function public.case_read(p_report uuid, p_side text default null, p_done boolean default false)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if p_side is null then
    update public.case_chats c set read_id = greatest(c.read_id, coalesce((select max(m.id) from public.case_messages m where m.chat_id = c.id), 0))
    where c.report_id = p_report and c.user_id = auth.uid();
  elsif public.is_admin() then
    update public.case_chats c set team_read_id = greatest(c.team_read_id, coalesce((select max(m.id) from public.case_messages m where m.chat_id = c.id), 0)),
      waiting_since = case when p_done then null else c.waiting_since end
    where c.report_id = p_report and c.side = p_side;
  else
    raise exception 'Not allowed';
  end if;
end;
$$;

create function public.set_case_name(p_name text)
returns void language plpgsql security definer set search_path = ''
as $$
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if char_length(btrim(coalesce(p_name, ''))) not between 2 and 40 then
    raise exception 'Use 2 to 40 letters.';
  end if;
  update public.team_settings set case_name = btrim(p_name);
end;
$$;

-- ------------------------------------------------------------------
-- Who covers a full or part refund right now, and what the shopper has
-- ------------------------------------------------------------------
create function public.case_cover(p_report uuid)
returns jsonb language sql stable security definer set search_path = ''
as $$
  select jsonb_build_object(
    'shopper', b.buyer is distinct from 'company' and r.kind <> 'lost' and x.has <= 0,
    'has', greatest(x.has, 0), -- what we already paid the shopper, or are paying at this moment
    'company', b.buyer is not distinct from 'company',
    'owes', case when b.buyer = 'company' then coalesce(b.paid, 0) else greatest(x.has, 0) end) -- if it's fraud
  from public.deal_reports r
  left join public.deal_buyers b on b.deal_id = r.deal_id
  cross join lateral (
    select coalesce(sum(case m.kind when 'payout' then m.amount else -m.amount end), 0) as has from public.money_moves m
    where m.deal_id = r.deal_id and m.kind in ('payout', 'take_back') and (m.status = 'sent' or (m.status = 'waiting' and m.tries > 0))) x
  where r.id = p_report and public.is_team();
$$;

-- ------------------------------------------------------------------
-- Opening a case
-- ------------------------------------------------------------------
drop function public.report_problem(uuid, text, text, text[]);
create function public.report_problem(p_deal uuid, p_kind text, p_note text, p_photos text[] default '{}')
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  v_deal public.deals;
  v_photos text[] := coalesce(p_photos, '{}');
  v_note text := left(btrim(coalesce(p_note, '')), 1000);
  r public.deal_reports;
  v_chat uuid;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or v_deal.client_id is distinct from (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.stage < 'shipped' then
    raise exception 'Problems can be reported once a deal has shipped';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal has ended. Message our team from your Profile.';
  end if;
  if exists (select 1 from public.deal_reports where deal_id = p_deal and status = 'open') then
    raise exception 'You already have an open case on this deal.';
  end if;
  -- decided already: reopening is the way, once
  if exists (select 1 from public.deal_reports where deal_id = p_deal and kind = p_kind) then
    raise exception 'We already decided this one. Reopen that case, or message our team from your Profile.';
  end if;
  if cardinality(v_photos) > 5 then
    raise exception 'Up to 5 photos';
  end if;
  if exists (select 1 from unnest(v_photos) p where public.photo_deal(p) is distinct from p_deal) then
    raise exception 'Those photos aren''t from this deal';
  end if;

  insert into public.deal_reports (deal_id, client_id, kind, photos) values (p_deal, v_deal.client_id, p_kind, v_photos) returning * into r;
  update public.deals set payout_hold = true where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Case ' || r.case_no || ' opened: ' || public.reason_label(p_kind) || '. The deal is on hold.');

  insert into public.case_chats (report_id, user_id, side) values (r.id, v_deal.client_id, 'client') returning id into v_chat;
  perform public.case_line(r.id, 'client', 'Problem reported: ' || public.reason_label(p_kind) || '. We answer within 24 hours.');
  if v_note <> '' then -- only our team reads this
    insert into public.case_messages (chat_id, body) values (v_chat, v_note);
  end if;
  update public.case_chats set read_id = (select max(m.id) from public.case_messages m where m.chat_id = v_chat) where id = v_chat;
  insert into public.case_chats (report_id, user_id, side) values (r.id, v_deal.shopper_id, 'shopper');
  perform public.case_line(r.id, 'shopper', 'The client reported a problem: ' || public.reason_label(p_kind) || '. Tell us your side here.', 'The client reported a problem');
  perform public.push_team('New case: ' || public.reason_label(p_kind), left(v_deal.title, 80), '/admin/reports/' || r.id, 'case-' || r.id);
  return r.id;
end;
$$;

-- reports from before this: their two chats, and the client's note in theirs
insert into public.case_chats (report_id, user_id, side)
  select r.id, d.client_id, 'client' from public.deal_reports r join public.deals d on d.id = r.deal_id
  union all select r.id, d.shopper_id, 'shopper' from public.deal_reports r join public.deals d on d.id = r.deal_id;
insert into public.case_messages (chat_id, body, created_at)
  select c.id, r.note, r.created_at from public.case_chats c join public.deal_reports r on r.id = c.report_id
  where c.side = 'client' and btrim(r.note) <> '' order by r.created_at;
update public.case_chats c set read_id = m.id from public.case_messages m where m.chat_id = c.id;
update public.deal_reports set note = null where note is not null;

-- ------------------------------------------------------------------
-- The piece comes back first
-- ------------------------------------------------------------------
create function public.ask_return(p_report uuid, p_label text, p_courier text default null, p_tracking text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  r public.deal_reports;
  v_to text;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  perform 1 from public.deals d join public.deal_reports x on x.deal_id = d.id where x.id = p_report for update of d; -- the deal first, as everywhere
  select * into r from public.deal_reports where id = p_report for update;
  if r.id is null or r.status <> 'open' then
    raise exception 'This case has already been decided';
  end if;
  if r.kind = 'lost' then
    raise exception 'It''s lost, so it can''t come back.';
  end if;
  if split_part(coalesce(p_label, ''), '/', 1) <> p_report::text
    or not exists (select 1 from storage.objects where bucket_id = 'case-labels' and name = p_label) then
    raise exception 'The label didn''t upload. Try again.';
  end if;
  -- it goes to whoever covers the refund
  v_to := case when (public.case_cover(p_report) ->> 'shopper')::boolean then 'shopper' else 'us' end;
  update public.deal_reports set return_state = 'waiting', return_to = v_to, return_label = p_label, return_at = now(),
    return_courier = nullif(left(btrim(p_courier), 40), ''), return_tracking = nullif(left(btrim(p_tracking), 60), '') where id = p_report;
  if r.return_state is distinct from 'waiting' then
    perform public.case_line(p_report, 'client', 'Send it back with our label. Your refund goes out once it''s back.', 'Send it back with our label');
    perform public.case_line(p_report, 'shopper', case when v_to = 'shopper' then 'The client is sending the piece back to you.' else 'The client is sending the piece back to us.' end, 'The piece is coming back');
    perform public.queue_deal_email(r.deal_id, 'client', 'case_return', p_report::text, jsonb_build_object('case', p_report, 'no', r.case_no));
  else
    perform public.case_line(p_report, 'client', 'There''s a new label. Use this one.', 'New return label');
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- The decision. `p_back`: the piece is back. `p_shopper_covers`: left empty,
-- the rule picks it.
-- ------------------------------------------------------------------
drop function public.resolve_report(uuid, text, numeric, text, boolean);
create function public.resolve_report(p_report uuid, p_outcome text, p_amount numeric, p_note text, p_shopper_covers boolean default null, p_fraud boolean default false, p_back boolean default false)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  v_report public.deal_reports;
  v_deal public.deals;
  v_out text := p_outcome;
  v_amount numeric := p_amount;
  v_cover jsonb;
  v_covers boolean;
  v_owes numeric := 0;
  v_client text;
  v_shopper text;
begin
  if not public.is_team() then
    raise exception 'Not allowed';
  end if;
  perform 1 from public.deals d join public.deal_reports r on r.deal_id = d.id where r.id = p_report for update of d; -- the deal first, as everywhere
  select * into v_report from public.deal_reports where id = p_report for update;
  if not found or v_report.status <> 'open' then
    raise exception 'This report has already been decided';
  end if;
  if p_outcome is null or p_outcome not in ('refunded', 'part_refunded', 'rejected') then
    raise exception 'Choose refunded, part_refunded or rejected';
  end if;
  if p_outcome = 'part_refunded' and (p_amount is null or p_amount <= 0) then
    raise exception 'Enter the part refund amount';
  end if;
  if p_back and v_report.return_state is distinct from 'waiting' then
    raise exception 'This case has changed. Refresh the page.';
  end if;
  if p_fraud and p_outcome <> 'refunded' then
    raise exception 'Fraud means a full refund.';
  end if;
  select * into v_deal from public.deals where id = v_report.deal_id;

  -- a reopened case keeps what it already gave
  if v_report.before = 'part_refunded' and p_outcome = 'rejected' then
    v_out := 'part_refunded';
    v_amount := v_report.refund_amount;
  elsif v_report.before = 'part_refunded' and p_outcome = 'part_refunded' and p_amount <= v_report.refund_amount then
    raise exception 'They already got %. Enter the new total.', public.cad(v_report.refund_amount);
  end if;
  if v_out = 'part_refunded' and v_amount >= (select p.total + coalesce((select sum(x.total) from public.payments x where x.extra_of = p.id and x.status = 'paid' and x.problem is null), 0)
      from public.payments p where p.deal_id = v_deal.id and p.extra_of is null and p.status = 'paid') then
    raise exception 'That''s everything they paid. Pick Full refund.';
  end if;

  v_cover := public.case_cover(p_report);
  v_covers := case
    when p_fraud then true
    when p_shopper_covers is not null then p_shopper_covers
    -- nothing new: who covers it stays too
    when v_report.before = 'part_refunded' and p_outcome = 'rejected' then v_report.shopper_covers
    else (v_cover ->> 'shopper')::boolean end;

  update public.deal_reports
    set status = v_out, shopper_covers = v_covers, refund_amount = case when v_out = 'part_refunded' then v_amount end,
        resolved_at = now(), fraud = coalesce(p_fraud, false),
        return_state = case when return_state = 'waiting' then case when p_back then 'back' else 'skipped' end else return_state end
    where id = p_report;
  insert into public.report_notes (report_id, note)
    select p_report, left(trim(p_note), 1000) where trim(p_note) <> ''
    on conflict (report_id) do update set note = excluded.note;
  if v_out = 'refunded' and (v_report.kind = 'fake' or p_fraud) then
    update public.shoppers set flagged = true where id = v_deal.shopper_id;
  end if;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (v_deal.id, null, 'system', 'Case ' || v_report.case_no || ' is closed.');

  update public.deals
    set payout_hold = false,
        refund_amount = case when v_out = 'part_refunded' then v_amount else refund_amount end,
        status = case
          when v_out = 'refunded' then 'refunded'::public.deal_status
          when v_out = 'part_refunded' then 'completed'::public.deal_status
          else status
        end,
        end_reason = case when v_out = 'rejected' then end_reason else v_report.kind end,
        closed_at = case when v_out = 'rejected' then closed_at else coalesce(closed_at, now()) end
    where id = v_deal.id;
  if v_deal.status = 'completed' and v_out = 'refunded' then
    -- it had ended already: the same as for a deal that was still open
    update public.shoppers set finds = greatest(finds - 1, 0) where id = v_deal.shopper_id;
    perform public.queue_deal_email(v_deal.id, 'client', 'ended', p_report || ':case', jsonb_build_object('by', 'admin', 'reviewed', true, 'case', p_report));
    perform public.queue_deal_email(v_deal.id, 'shopper', 'ended', p_report || ':case', jsonb_build_object('by', 'admin', 'reviewed', true, 'case', p_report));
    perform public.plan_deal(v_deal.id);
  end if;

  if p_fraud then
    v_owes := coalesce((v_cover ->> 'owes')::numeric, 0);
    if v_owes > 0 then
      insert into public.shopper_debts (shopper_id, deal_id, report_id, amount) values (v_deal.shopper_id, v_deal.id, p_report, v_owes);
    end if;
    begin
      perform public.add_strike(v_deal.shopper_id, 'shopper', 'Case ' || v_report.case_no || ': ' || case v_report.kind when 'fake' then 'the piece was fake on purpose.'
        when 'lost' then 'the piece was never shipped.' else 'fraud.' end, v_deal.id, true);
    exception when others then
      raise warning 'strike: %', sqlerrm; -- never stop the client's refund
    end;
  end if;

  v_client := case v_out
    when 'refunded' then 'Decision: full refund.' || case when v_deal.pay_state = 'paid' then ' Banks take 5 to 10 business days.' else '' end
    when 'part_refunded' then case when p_outcome = 'rejected' then 'Decision: no change. You keep your part refund.'
      else 'Decision: part refund' || case when v_deal.pay_state = 'paid' then ' of ' || public.cad(v_amount) || ' in total' else '' end || '.' end
    else 'Decision: no refund.' end;
  v_shopper := case v_out
    when 'refunded' then 'Decision: full refund to the client.' || case
      when p_fraud and v_owes > 0 then ' You owe ' || public.cad(v_owes) || ' back. Your account is suspended until it''s settled.'
      when p_fraud then ' Your account is suspended.'
      when v_covers then case when v_report.return_to = 'shopper' and p_back then ' The piece is back with you.' else '' end
      when (v_cover ->> 'company')::boolean then ''
      when (v_cover ->> 'has')::numeric > 0 then ' You keep the item price.'
      else ' You get back what you spent.' end
    when 'part_refunded' then case when p_outcome = 'rejected' then 'Decision: no change.'
      else 'Decision: part refund to the client.' || case when v_covers then ' It comes off your pay.' else ' We cover it.' end end
    else 'Decision: no refund.' || case when v_deal.status = 'active' then ' The deal carries on.' else '' end end;
  perform public.case_line(p_report, 'client', v_client, 'Your case is decided');
  perform public.case_line(p_report, 'shopper', v_shopper, 'Your case is decided');
  update public.case_chats set waiting_since = null where report_id = p_report;
  if v_out = 'rejected' then
    perform public.queue_deal_email(v_deal.id, 'client', 'case_closed', p_report || ':' || extract(epoch from now())::bigint,
      jsonb_build_object('case', p_report, 'no', v_report.case_no, 'again', not v_report.client_reopened and v_deal.status = 'active'));
  end if;
end;
$$;

-- the client: once, within 48 hours, and says why. Our team: any time.
-- A full refund has nothing left to decide.
create function public.reopen_case(p_report uuid, p_why text default null)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  r public.deal_reports;
  d public.deals;
  v_team boolean := public.is_admin();
  v_why text := left(btrim(coalesce(p_why, '')), 1000);
  v_id bigint;
begin
  perform 1 from public.deals x join public.deal_reports y on y.deal_id = x.id where y.id = p_report for update of x;
  select * into r from public.deal_reports where id = p_report for update;
  select * into d from public.deals where id = r.deal_id;
  -- someone from our team who is this deal's client: as the client, unless there's no reason given
  if v_team and r.client_id = auth.uid() and v_why <> '' then
    v_team := false;
  end if;
  if r.id is null or not (v_team or r.client_id is not distinct from auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if r.status not in ('rejected', 'part_refunded') or d.status not in ('active', 'completed')
    or exists (select 1 from public.deal_reports where deal_id = d.id and status = 'open') then
    raise exception 'This case can''t be reopened.';
  end if;
  if not v_team then
    if r.client_reopened then
      raise exception 'You already reopened this case once.';
    end if;
    -- they confirmed delivery after a no: that ends it
    if r.resolved_at < now() - interval '48 hours' or (r.status = 'rejected' and d.status <> 'active') then
      raise exception 'This case can''t be reopened any more. Message our team from your Profile.';
    end if;
    if char_length(v_why) < 3 then
      raise exception 'Tell us why.';
    end if;
  end if;
  update public.deal_reports set status = 'open', before = r.status, reopened_at = now(), resolved_at = null,
    client_reopened = client_reopened or not v_team, return_state = null where id = p_report;
  update public.deals set payout_hold = true where id = d.id;
  insert into public.messages (deal_id, sender_id, kind, body) values (d.id, null, 'system', 'Case ' || r.case_no || ' is open again.' || case when d.status = 'active' then ' The deal is on hold.' else '' end);
  perform public.case_line(p_report, 'client', 'Case reopened. We answer within 24 hours.', case when v_team then 'Your case is open again' end);
  perform public.case_line(p_report, 'shopper', 'Case reopened. We''re taking another look.', 'Your case is open again');
  if not v_team then
    insert into public.case_messages (chat_id, body) select id, v_why from public.case_chats where report_id = p_report and side = 'client' returning id into v_id;
    update public.case_chats set waiting_since = now(), read_id = v_id where report_id = p_report and side = 'client';
    perform public.push_team('Case ' || r.case_no || ' reopened', left(d.title, 80), '/admin/reports/' || p_report, 'case-' || p_report);
  end if;
end;
$$;

-- ------------------------------------------------------------------
-- What a shopper owes
-- ------------------------------------------------------------------
-- Stripe could take it back from them after all
create function public.debt_taken_back()
returns trigger language plpgsql security definer set search_path = ''
as $$
begin
  update public.shopper_debts set settled_at = now()
  where deal_id = new.deal_id and settled_at is null
    and not exists (select 1 from public.money_moves where deal_id = new.deal_id and kind = 'take_back' and status = 'waiting');
  return null;
end;
$$;
create trigger money_moves_debt after update of status on public.money_moves
  for each row when (new.kind = 'take_back' and new.status = 'sent' and old.status = 'waiting') execute function public.debt_taken_back();

-- they paid us another way
create function public.settle_debt(p_debt uuid)
returns void language plpgsql security definer set search_path = ''
as $$
declare
  x public.shopper_debts;
  m public.money_moves;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  select * into x from public.shopper_debts where id = p_debt;
  perform 1 from public.deals where id = x.deal_id for update; -- the deal first, as everywhere
  select * into x from public.shopper_debts where id = p_debt for update;
  if x.id is null or x.settled_at is not null then
    raise exception 'Already settled.';
  end if;
  -- Stripe must not take it a second time
  for m in select * from public.money_moves where deal_id = x.deal_id and kind = 'take_back' and status = 'waiting' for update loop
    if m.tries > 0 and m.next_at - least(interval '10 minutes' * power(2, least(m.tries - 1, 8)), interval '1 day') > now() - interval '2 minutes' then
      raise exception 'Stripe is trying to take it back right now. Try again in 2 minutes.';
    end if;
    update public.money_moves set status = 'sent', stripe_id = 'by_hand:' || m.id, sent_at = now(), problem = null where id = m.id;
    insert into public.money_log (kind, amount, payment_id, deal_id, stripe_id, test) values ('payout_back', m.amount, m.payment_id, m.deal_id, 'by_hand:' || m.id, m.test)
    on conflict (kind, stripe_id) do nothing;
  end loop;
  update public.shopper_debts set settled_at = now() where id = p_debt and settled_at is null;
end;
$$;

-- ------------------------------------------------------------------
-- Reminders: a first answer in 24 hours, then an update every 2 days
-- ------------------------------------------------------------------
create function public.case_nudges()
returns void language plpgsql security definer set search_path = ''
as $$
declare
  x record;
begin
  for x in
    select r.id, r.case_no, left(d.title, 80) as item, a.at, a.at is distinct from f.at as first
    from public.deal_reports r join public.deals d on d.id = r.deal_id
    cross join lateral (select max(m.created_at) as at from public.case_messages m join public.case_chats c on c.id = m.chat_id
      where c.report_id = r.id and c.side = 'client' and m.from_team and m.kind = 'user' and m.created_at > coalesce(r.reopened_at, r.created_at)) f
    cross join lateral (select coalesce(f.at, r.reopened_at, r.created_at) as at) a
    where r.status = 'open' and r.return_state is distinct from 'waiting'
  loop
    if x.at < now() - (case when x.first then interval '24 hours' else interval '48 hours' end) then
      if public.first_time('caselate:' || x.id || x.at) then
        perform public.push_team('Case ' || x.case_no || ' is late', x.item || ' · The client is waiting for an answer', '/admin/reports/' || x.id, 'case-' || x.id);
      end if;
    elsif x.at < now() - (case when x.first then interval '18 hours' else interval '42 hours' end) and public.first_time('casedue:' || x.id || x.at) then
      perform public.push_team('Case ' || x.case_no || ': answer within 6 hours', x.item, '/admin/reports/' || x.id, 'case-' || x.id);
    end if;
  end loop;

  -- the piece still has to come back
  for x in
    select r.id, r.case_no, r.client_id, r.return_at, left(d.title, 80) as item, d.request_id from public.deal_reports r join public.deals d on d.id = r.deal_id
    where r.status = 'open' and r.return_state = 'waiting' and r.return_at < now() - interval '3 days'
  loop
    if x.return_at < now() - interval '14 days' then
      if public.first_time('caseback14:' || x.id || x.return_at) then
        perform public.push_team('Not back after 14 days', 'Case ' || x.case_no || ' · ' || x.item, '/admin/reports/' || x.id, 'case-' || x.id);
      end if;
    elsif coalesce(public.is_daytime(x.client_id), true) and public.first_time('caseback3:' || x.id || x.return_at) then
      perform public.queue_push(x.client_id, 'client', 'Sent it back yet?', x.item || ' · Your refund goes out once it''s back', '/cases/' || x.id, 'case-' || x.id, x.request_id, 'team');
    end if;
  end loop;

  -- our answer, not opened for an hour: one email until they open the chat.
  -- For the shopper the case itself too: only an alert told them about it.
  for x in
    select r.id, r.case_no, r.deal_id, c.id as chat, c.side, c.read_id from public.case_chats c join public.deal_reports r on r.id = c.report_id
    where r.status = 'open' and exists (select 1 from public.case_messages m
      where m.chat_id = c.id and m.from_team and (m.kind = 'user' or c.side = 'shopper') and m.id > c.read_id and m.created_at < now() - interval '1 hour')
  loop
    perform public.queue_deal_email(x.deal_id, x.side, 'case_reply', x.chat || ':' || x.read_id, jsonb_build_object('case', x.id, 'no', x.case_no));
  end loop;
end;
$$;

revoke all on function public.case_send(uuid, text, text[]), public.case_reply(uuid, text, text, text[]), public.case_read(uuid, text, boolean), public.set_case_name(text),
  public.case_cover(uuid), public.report_problem(uuid, text, text, text[]), public.ask_return(uuid, text, text, text),
  public.resolve_report(uuid, text, numeric, text, boolean, boolean, boolean), public.reopen_case(uuid, text), public.settle_debt(uuid) from public, anon;
grant execute on function public.case_send(uuid, text, text[]), public.case_reply(uuid, text, text, text[]), public.case_read(uuid, text, boolean), public.set_case_name(text),
  public.case_cover(uuid), public.report_problem(uuid, text, text, text[]), public.ask_return(uuid, text, text, text),
  public.resolve_report(uuid, text, numeric, text, boolean, boolean, boolean), public.reopen_case(uuid, text), public.settle_debt(uuid) to authenticated;
revoke all on function public.debt_taken_back(), public.case_nudges() from public, anon, authenticated;
