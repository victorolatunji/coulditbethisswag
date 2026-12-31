-- Seven small gaps from the security check of 2026-12-31. Run this BEFORE the new code.

-- 1. Once we paid the store, a shopper can't end the deal alone: our team decides.
create or replace function public.team_decides(d public.deals, p_line text, p_why text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  if d.escalated_at is not null and d.escalation_done_at is null then
    raise exception 'Our team is already reviewing this deal.';
  end if;
  update public.deals
  set cancel_request_reason = null, cancel_requested_at = null, cancel_declined_at = null, escalated_at = now(), escalation_done_at = null
  where id = d.id;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (d.id, null, 'system', p_line || ' The deal is paused until our team decides.');
  perform public.push_team('Deal to decide: we paid the store', left(d.title, 80) || ' · ' || p_why, '/admin/reviews?tab=cancels', 'cancel-' || d.id);
end $$;
revoke all on function public.team_decides(public.deals, text, text) from public, anon, authenticated;

CREATE OR REPLACE FUNCTION public.cancel_deal(p_deal uuid, p_reason text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_deal public.deals;
  v_me uuid := (select auth.uid());
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal has already ended';
  end if;
  if v_deal.stage >= 'shipped' then
    raise exception 'Shipped deals can''t be cancelled. Use Report a problem instead.';
  end if;

  if public.ship_waiting(p_deal) and not public.is_team() then
    raise exception 'You already sent it, so it can''t be cancelled. Message our team.';
  end if;

  if v_deal.client_id = v_me then
    if v_deal.stage <> 'accepted' then
      raise exception 'Sourcing has started, so send a cancel request instead.';
    end if;
    if p_reason not in ('changed_mind', 'found_elsewhere', 'too_slow', 'other') then
      raise exception 'Choose a reason';
    end if;
  elsif v_deal.shopper_id = v_me then
    if p_reason not in ('cant_get', 'failed_auth') then
      raise exception 'Choose a reason';
    end if;
    -- no mark when we took over 3 days to pay for it, or can't pay the shop
    -- we already paid the store: our team decides, so nobody walks off with it
    if exists (select 1 from public.deal_buyers where deal_id = p_deal and buyer = 'company' and paid_at is not null) then
      perform public.team_decides(v_deal, 'The shopper can''t complete this deal: ' || public.reason_label(p_reason) || '.', public.reason_label(p_reason));
      return;
    end if;
    if p_reason = 'cant_get' and not exists (select 1 from public.deal_buyers where deal_id = p_deal and refused_at is not null) and coalesce(public.waiting_to_buy(p_deal) < interval '3 days', true) then
      update public.shoppers set cant_get_count = cant_get_count + 1 where id = v_me;
    end if;
  elsif not public.is_team() then
    raise exception 'Not allowed';
  end if;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'Deal cancelled: ' || public.reason_label(p_reason) || '. ' || public.refund_words(v_deal, public.client_covers_fee(v_deal, p_reason, true)));
  update public.deals
    set status = 'cancelled', end_reason = p_reason, ended_by = v_me, closed_at = now(),
        cancel_request_reason = null, cancel_requested_at = null
    where id = p_deal;
end;
$function$;

CREATE OR REPLACE FUNCTION public.answer_cancel(p_deal uuid, p_accept boolean, p_reason text DEFAULT NULL::text, p_note text DEFAULT NULL::text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_deal public.deals;
  v_me uuid := (select auth.uid());
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or (v_deal.shopper_id <> v_me and not public.is_team()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' or v_deal.cancel_requested_at is null then
    raise exception 'There''s no cancel request to answer';
  end if;

  if p_accept and not public.is_team() and exists (select 1 from public.deal_buyers where deal_id = p_deal and buyer = 'company' and paid_at is not null) then
    perform public.team_decides(v_deal, 'The shopper agreed to cancel.', 'Client: ' || public.reason_label(v_deal.cancel_request_reason));
    return;
  end if;
  if p_accept then
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system', 'The shopper agreed to cancel. Deal cancelled. ' ||
      public.refund_words(v_deal, public.client_covers_fee(v_deal, v_deal.cancel_request_reason, true)));
    update public.deals
      set status = 'cancelled', end_reason = v_deal.cancel_request_reason, ended_by = v_me, closed_at = now(),
          cancel_request_reason = null, cancel_requested_at = null
      where id = p_deal;
  else
    if p_reason is null or p_reason not in ('already_bought', 'already_checked', 'other') then
      raise exception 'Choose a reason for declining';
    end if;
    update public.deals
      set cancel_request_reason = null, cancel_requested_at = null, cancel_declined_at = now()
      where id = p_deal;
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system',
      'The shopper declined the cancel request: ' || public.reason_label(p_reason) || '.' ||
      coalesce(' "' || v_note || '"', '') || ' The deal carries on.');
  end if;
end;
$function$;

-- 2. No contact details or names like ours in names, bios and cities.
create or replace function public.team_name(p_name text) returns boolean
language sql immutable set search_path = '' as $$
  select n like '%coulditbethis%'
    or n in ('cibt', 'cibtteam', 'cibtsupport', 'cibtadmin', 'cibtofficial', 'admin', 'administrator', 'moderator',
      'support', 'supportteam', 'teamsupport', 'customersupport', 'customerservice', 'ourteam')
  from (select regexp_replace(translate(lower(coalesce(p_name, '')), '01', 'oi'), '[^a-z]', '', 'g') as n) x;
$$;

-- like in the deal chat, but a site needs small letters, so "shoes.Shop with me" stays
create or replace function public.hide_card_contacts(p_text text) returns text
language sql immutable set search_path = '' as $$
  select regexp_replace(regexp_replace(public.hide_contacts(p_text), '(https?://|www\.)\S+', '•••', 'gi'),
    '\m[A-Za-z0-9-]+\.(com|net|org|co|io|me|ly|app|link|shop|store|uk)\M(/\S*)?', '•••', 'g');
$$;

-- null when the name is fine, otherwise what to tell them
create or replace function public.bad_name(p_name text) returns text
language sql immutable set search_path = '' as $$
  select case
    when public.team_name(p_name) then 'That name is ours. Pick another one.'
    when public.hide_card_contacts(p_name) is distinct from p_name then 'Leave contact details out of your name.'
  end;
$$;

create or replace function public.check_card() returns trigger
language plpgsql security definer set search_path = '' as $$
declare
  o jsonb := case when tg_op = 'UPDATE' then to_jsonb(old) else '{}' end;
  n jsonb := to_jsonb(new);
  k text := case when tg_table_name = 'profiles' then 'display_name' else 'name' end;
  v_bad text;
begin
  if public.is_team() then
    return new;
  end if;
  if n ->> k is distinct from o ->> k then
    v_bad := public.bad_name(n ->> k);
    if v_bad is not null then
      raise exception '%', v_bad;
    end if;
  end if;
  if n ->> 'city' is distinct from o ->> 'city' then
    new.city := public.hide_card_contacts(new.city);
  end if;
  if tg_table_name = 'shoppers' then
    if n ->> 'bio' is distinct from o ->> 'bio' then
      new.bio := public.hide_card_contacts(new.bio);
    end if;
    if n ->> 'reply_time' is distinct from o ->> 'reply_time' then
      new.reply_time := public.hide_card_contacts(new.reply_time);
    end if;
  end if;
  return new;
end $$;
revoke all on function public.check_card() from public, anon, authenticated;
create trigger profiles_card before insert or update on public.profiles for each row execute function public.check_card();
create trigger shoppers_card before insert or update on public.shoppers for each row execute function public.check_card();
create trigger applications_card before insert on public.shopper_applications for each row execute function public.check_card();

CREATE OR REPLACE FUNCTION public.handle_new_user()
 RETURNS trigger
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
begin
  insert into public.profiles (id, display_name)
  values (new.id, case when public.bad_name(new.raw_user_meta_data ->> 'name') is null then left(nullif(btrim(new.raw_user_meta_data ->> 'name'), ''), 60) end);
  return new;
end;
$function$;

CREATE OR REPLACE FUNCTION public.choose_handle(p_handle text)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_handle text := lower(trim(p_handle));
begin
  if v_handle !~ '^[a-z0-9_]{3,30}$' then
    raise exception 'Use 3 to 30 letters, numbers or _.';
  end if;
  if public.team_name(v_handle) and not public.is_team() then
    raise exception 'That username is taken.';
  end if;
  if not exists (select 1 from public.shoppers where id = auth.uid() and not handle_chosen) then
    raise exception 'Your username is already set.';
  end if;
  begin
    update public.shoppers set handle = v_handle, handle_chosen = true where id = auth.uid();
  exception when unique_violation then
    raise exception 'That username is taken.';
  end;
end;
$function$;

CREATE OR REPLACE FUNCTION public.handle_available(p_handle text)
 RETURNS boolean
 LANGUAGE sql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
  select lower(p_handle) ~ '^[a-z0-9_]{3,30}$'
    and (public.is_team() or not public.team_name(p_handle))
    and not exists (select 1 from public.shoppers where handle = lower(p_handle) and id <> auth.uid());
$function$;

-- 3. The database sets the date, never the person.
create or replace function public.keep_dates() returns trigger
language plpgsql set search_path = '' as $$
begin
  if current_user in ('anon', 'authenticated') then
    new.created_at := case when tg_op = 'INSERT' then now() else old.created_at end;
  end if;
  return new;
end $$;
create trigger messages_dates before insert on public.messages for each row execute function public.keep_dates();
create trigger ratings_dates before insert or update on public.ratings for each row execute function public.keep_dates();
create trigger requests_dates before insert or update on public.requests for each row execute function public.keep_dates();
create trigger quotes_dates before insert or update on public.quotes for each row execute function public.keep_dates();
create trigger shoppers_dates before insert or update on public.shoppers for each row execute function public.keep_dates();

-- 4. Nobody gives themselves the badge back.
CREATE OR REPLACE FUNCTION public.guard_shopper()
 RETURNS trigger
 LANGUAGE plpgsql
 SET search_path TO ''
AS $function$
begin
  if public.is_trusted() then
    return new;
  end if;
  if new.vetted is distinct from old.vetted
    or new.rating_avg is distinct from old.rating_avg
    or new.rating_count is distinct from old.rating_count
    or new.finds is distinct from old.finds
    or new.handle is distinct from old.handle
    or new.cant_get_count is distinct from old.cant_get_count
    or new.flagged is distinct from old.flagged
    or new.vetting_applied_at is distinct from old.vetting_applied_at
    or new.strikes is distinct from old.strikes
    or new.quoting_paused is distinct from old.quoting_paused
    or new.paused_until is distinct from old.paused_until
    or new.suspended is distinct from old.suspended
    or new.was_vetted is distinct from old.was_vetted then
    raise exception 'Only an admin can change that';
  end if;
  return new;
end;
$function$;

-- 5. A case: each side reads what its own page shows, our team reads all of it.
revoke select on public.deal_reports from anon, authenticated;
grant select (id, deal_id, client_id, kind, photos, status, created_at, resolved_at, case_no, return_state, reopened_at, client_reopened)
  on public.deal_reports to authenticated;

create or replace function public.admin_reports() returns setof public.deal_reports
language sql stable security definer set search_path = '' as $$
  select * from public.deal_reports where (select public.is_admin());
$$;

create or replace function public.my_case(p_report uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object(
    'refund_amount', case when r.status = 'part_refunded' then r.refund_amount end,
    'return_to', r.return_to,
    'return_label', case when c.side = 'client' then r.return_label end,
    'return_courier', case when c.side = 'client' then r.return_courier end,
    'return_tracking', case when c.side = 'client' then r.return_tracking end)
  from public.deal_reports r join public.case_chats c on c.report_id = r.id
  where r.id = p_report and c.user_id = (select auth.uid())
  limit 1;
$$;

create or replace function public.my_case_label(p_path text) returns boolean
language sql stable security definer set search_path = '' as $$
  select exists (select 1 from public.deal_reports where return_label = p_path and client_id = (select auth.uid()));
$$;
revoke all on function public.admin_reports(), public.my_case(uuid), public.my_case_label(text) from public, anon;
grant execute on function public.admin_reports(), public.my_case(uuid), public.my_case_label(text) to authenticated;
alter policy "case labels: the client and admin see" on storage.objects
  using (bucket_id = 'case-labels' and (public.is_admin() or public.my_case_label(name)));

-- 6. A high limit on requests, so nobody floods the shoppers.
create or replace function public.limit_requests() returns trigger
language plpgsql security definer set search_path = '' as $$
begin
  if public.is_team() then
    return new;
  end if;
  perform pg_advisory_xact_lock(hashtextextended('requests:' || new.client_id, 0));
  if (select count(*) from public.requests where client_id = new.client_id and status in ('open', 'quoted', 'review')) >= 30 then
    raise exception 'You have 30 open requests. Cancel one to send another.' using errcode = 'P0452';
  elsif (select count(*) from public.requests where client_id = new.client_id and created_at > now() - interval '24 hours') >= 50 then
    raise exception 'That''s a lot of requests for one day. Try again tomorrow.' using errcode = 'P0452';
  end if;
  return new;
end $$;
revoke all on function public.limit_requests() from public, anon, authenticated;
create trigger requests_many before insert on public.requests for each row execute function public.limit_requests();
