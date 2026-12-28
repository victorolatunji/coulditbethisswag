-- Four actions asked "is this our team?" with is_trusted(), which always says
-- yes inside a security definer function. Any signed-in account could call
-- them on a deal directly, past the buttons in the app. They now ask is_team().

-- our team, or the server itself (nobody signed in)
create function public.is_team()
returns boolean language sql stable security definer set search_path = ''
as $$
  select public.is_admin()
    or ((select auth.uid()) is null and coalesce((select auth.jwt()) ->> 'role', '') not in ('anon', 'authenticated'));
$$;
revoke all on function public.is_team() from public, anon;
grant execute on function public.is_team() to authenticated, service_role;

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

CREATE OR REPLACE FUNCTION public.resolve_escalation(p_deal uuid, p_cancel boolean, p_note text DEFAULT NULL::text, p_changed_mind boolean DEFAULT false)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_deal public.deals;
  v_reason text := case when p_changed_mind then 'changed_mind' else 'admin' end;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  if not public.is_team() then
    raise exception 'Not allowed';
  end if;
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or v_deal.escalated_at is null or v_deal.escalation_done_at is not null then
    raise exception 'There''s no review waiting on this deal';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal has already ended';
  end if;

  if p_cancel then
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system',
      'Our team reviewed it: deal cancelled. ' || public.refund_words(v_deal, public.client_covers_fee(v_deal, v_reason, true)) || coalesce(' "' || v_note || '"', ''));
    update public.deals
      set escalation_done_at = now(), status = 'cancelled', end_reason = v_reason,
          ended_by = (select auth.uid()), closed_at = now()
      where id = p_deal;
  else
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system',
      'Our team reviewed it: the deal carries on.' || coalesce(' "' || v_note || '"', ''));
    update public.deals set escalation_done_at = now() where id = p_deal;
  end if;
end;
$function$;

CREATE OR REPLACE FUNCTION public.resolve_report(p_report uuid, p_outcome text, p_amount numeric, p_note text, p_shopper_covers boolean DEFAULT true)
 RETURNS void
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_report public.deal_reports;
  v_deal public.deals;
  v_line text;
begin
  if not public.is_team() then
    raise exception 'Not allowed';
  end if;
  perform 1 from public.deals d join public.deal_reports r on r.deal_id = d.id where r.id = p_report for update of d; -- the deal first, as everywhere
  select * into v_report from public.deal_reports where id = p_report for update;
  if not found or v_report.status <> 'open' then
    raise exception 'This report has already been decided';
  end if;
  if p_outcome not in ('refunded', 'part_refunded', 'rejected') then
    raise exception 'Choose refunded, part_refunded or rejected';
  end if;
  if p_outcome = 'part_refunded' and (p_amount is null or p_amount <= 0) then
    raise exception 'Enter the part refund amount';
  end if;
  select * into v_deal from public.deals where id = v_report.deal_id for update;

  if p_outcome = 'part_refunded' and p_amount >= (select p.total + coalesce((select sum(x.total) from public.payments x where x.extra_of = p.id and x.status = 'paid' and x.problem is null), 0)
      from public.payments p where p.deal_id = v_deal.id and p.status = 'paid') then
    raise exception 'That''s everything they paid. Pick Full refund.';
  end if;

  update public.deal_reports
    set status = p_outcome, shopper_covers = coalesce(p_shopper_covers, true), refund_amount = case when p_outcome = 'part_refunded' then p_amount end,
        resolved_at = now()
    where id = p_report;
  insert into public.report_notes (report_id, note)
    select p_report, left(trim(p_note), 1000) where trim(p_note) <> ''
    on conflict (report_id) do update set note = excluded.note;

  if p_outcome = 'refunded' then
    v_line := 'Problem reviewed: full refund to the client.';
    if v_report.kind = 'fake' then
      update public.shoppers set flagged = true where id = v_deal.shopper_id;
    end if;
  elsif p_outcome = 'part_refunded' then
    v_line := 'Problem reviewed: part refund to the client.';
  else
    v_line := 'Problem reviewed: no refund.';
  end if;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (v_deal.id, null, 'system', v_line);

  update public.deals
    set payout_hold = false,
        refund_amount = case when p_outcome = 'part_refunded' then p_amount else refund_amount end,
        status = case
          when p_outcome = 'refunded' then 'refunded'::public.deal_status
          when p_outcome = 'part_refunded' then 'completed'::public.deal_status
          else status
        end,
        end_reason = case when p_outcome = 'rejected' then end_reason else v_report.kind end,
        closed_at = case when p_outcome = 'rejected' then closed_at else coalesce(closed_at, now()) end
    where id = v_deal.id;
end;
$function$;
