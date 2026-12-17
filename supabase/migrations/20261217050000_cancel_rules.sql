-- CouldItBeThisSWAG: cancelling, problem reports, and keeping chat history.
--
-- Who can cancel a deal, and when:
--   Client   Accepted stage:          Cancel (ends straight away, full refund)
--            Sourcing or Checked:     Request cancel (the shopper accepts or declines)
--   Shopper  Any time before Shipped: Can't get it (counts on their record)
--                                     Failed authentication (doesn't count)
--   Admin    Any time before Shipped: Cancel
--   Nobody can cancel once a deal has Shipped. The client can Report a
--   problem instead, and an admin decides by type:
--     lost              full refund once tracking confirms it
--     fake              full refund, item returned, shopper flagged
--     not_as_described  full refund if returned, part refund if kept
--     changed_mind      no refund (shipped means final)
--     other             the admin decides
--   While a report is open the shopper's payout is on hold.
--
-- Chat history: when a deal ends its messages are no longer deleted. The
-- two people on it then only see the summary lines (accepted, shipped,
-- cancelled...); admins can still read the whole chat.
-- Refunds are recorded here as a status; the money side comes with Stripe.

-- ------------------------------------------------------------------
-- New details on deals and shoppers
-- ------------------------------------------------------------------
alter table public.deals
  add column end_reason text,                               -- why it ended (a reason code)
  add column ended_by uuid references public.profiles (id) on delete set null,
  add column cancel_request_reason text,                    -- a client's pending cancel request
  add column cancel_requested_at timestamptz,
  add column payout_hold boolean not null default false,    -- true while a problem report is open
  add column refund_amount numeric(12, 2) check (refund_amount >= 0); -- part refunds

alter table public.shoppers
  add column cant_get_count integer not null default 0,     -- deals ended with "Can't get it"
  add column flagged boolean not null default false;        -- set when a fake is confirmed

-- shoppers still can't change their own record
create or replace function public.guard_shopper()
returns trigger
language plpgsql
set search_path = ''
as $$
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
    or new.flagged is distinct from old.flagged then
    raise exception 'Only an admin can change that';
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------------
-- Problem reports (after Shipped)
-- ------------------------------------------------------------------
create table public.deal_reports (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null unique references public.deals (id) on delete cascade, -- one per deal
  client_id uuid not null references public.profiles (id) on delete cascade,
  kind text not null check (kind in ('lost', 'fake', 'not_as_described', 'changed_mind', 'other')),
  note text check (char_length(note) <= 1000),
  photos text[] not null default '{}', -- comes with photo storage
  status text not null default 'open' check (status in ('open', 'refunded', 'part_refunded', 'rejected')),
  refund_amount numeric(12, 2) check (refund_amount >= 0),
  admin_note text check (char_length(admin_note) <= 1000),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);

alter table public.deal_reports enable row level security;

-- the two people on the deal can see the report; admins see all.
-- Reports are made and decided only through the functions below.
create policy "reports: deal members and admin read" on public.deal_reports
  for select to authenticated
  using (public.is_deal_member(deal_id) or public.is_admin());

grant select on public.deal_reports to authenticated;

-- ------------------------------------------------------------------
-- Chat history is kept
-- ------------------------------------------------------------------
create or replace function public.on_deal_closed()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if old.status = 'active' and new.status <> 'active' then
    update public.requests set status = 'closed' where id = new.request_id;
    if new.status = 'completed' then
      update public.shoppers set finds = finds + 1 where id = new.shopper_id;
    end if;
  end if;
  return new;
end;
$$;

-- members read the whole chat while the deal is open, and only the summary
-- lines after it ends; admins read everything
drop policy "messages: members read" on public.messages;
create policy "messages: members read" on public.messages
  for select to authenticated
  using (
    public.is_admin()
    or (
      public.is_deal_member(deal_id)
      and (
        kind = 'system'
        or exists (select 1 from public.deals d where d.id = messages.deal_id and d.status = 'active')
      )
    )
  );

-- ------------------------------------------------------------------
-- Reason labels, as they show in the chat
-- ------------------------------------------------------------------
create function public.reason_label(p_reason text)
returns text
language sql
immutable
set search_path = ''
as $$
  select case p_reason
    when 'changed_mind' then 'Changed my mind'
    when 'found_elsewhere' then 'Found it elsewhere'
    when 'too_slow' then 'Taking too long'
    when 'cant_get' then 'The shopper can''t get it'
    when 'failed_auth' then 'Failed authentication'
    when 'lost' then 'Lost in shipping'
    when 'fake' then 'Fake'
    when 'not_as_described' then 'Not as described'
    else 'Other'
  end;
$$;

-- ------------------------------------------------------------------
-- Deal functions
-- ------------------------------------------------------------------

-- end a deal before it ships (who and why decide if it's allowed)
create function public.cancel_deal(p_deal uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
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
    if p_reason = 'cant_get' then
      update public.shoppers set cant_get_count = cant_get_count + 1 where id = v_me;
    end if;
  elsif not public.is_trusted() then
    raise exception 'Not allowed';
  end if;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'Deal cancelled: ' || public.reason_label(p_reason) || '. Full refund to the client.');
  update public.deals
    set status = 'cancelled', end_reason = p_reason, ended_by = v_me, closed_at = now(),
        cancel_request_reason = null, cancel_requested_at = null
    where id = p_deal;
end;
$$;

-- client, during Sourcing or Checked: ask the shopper to cancel
create function public.request_cancel(p_deal uuid, p_reason text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or v_deal.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal has already ended';
  end if;
  if v_deal.stage not in ('sourcing', 'checked') then
    raise exception 'A cancel request is only for Sourcing and Checked';
  end if;
  if v_deal.cancel_requested_at is not null then
    raise exception 'You''ve already asked. Waiting for the shopper.';
  end if;
  if p_reason not in ('changed_mind', 'found_elsewhere', 'too_slow', 'other') then
    raise exception 'Choose a reason';
  end if;

  update public.deals set cancel_request_reason = p_reason, cancel_requested_at = now() where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The client asked to cancel: ' || public.reason_label(p_reason) || '. Waiting for the shopper.');
end;
$$;

-- shopper (or admin): accept or decline the client's cancel request
create function public.answer_cancel(p_deal uuid, p_accept boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_me uuid := (select auth.uid());
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or (v_deal.shopper_id <> v_me and not public.is_trusted()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' or v_deal.cancel_requested_at is null then
    raise exception 'There''s no cancel request to answer';
  end if;

  if p_accept then
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system', 'The shopper agreed to cancel. Deal cancelled, refund to the client.');
    update public.deals
      set status = 'cancelled', end_reason = v_deal.cancel_request_reason, ended_by = v_me, closed_at = now(),
          cancel_request_reason = null, cancel_requested_at = null
      where id = p_deal;
  else
    update public.deals set cancel_request_reason = null, cancel_requested_at = null where id = p_deal;
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system', 'The shopper declined the cancel request. The deal carries on.');
  end if;
end;
$$;

-- client, after Shipped: report a problem; the shopper's payout goes on hold
create function public.report_problem(p_deal uuid, p_kind text, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or v_deal.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.stage < 'shipped' or v_deal.status not in ('active', 'completed') then
    raise exception 'Problems can be reported once a deal has shipped';
  end if;
  if exists (select 1 from public.deal_reports where deal_id = p_deal) then
    raise exception 'You''ve already reported a problem on this deal';
  end if;

  insert into public.deal_reports (deal_id, client_id, kind, note)
  values (p_deal, v_deal.client_id, p_kind, nullif(left(trim(p_note), 1000), ''));
  update public.deals set payout_hold = true where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The client reported a problem: ' || public.reason_label(p_kind) || '. Our team will review it.');
end;
$$;

-- admin: decide a problem report
--   refunded       full refund, the deal ends as refunded (a fake also flags the shopper)
--   part_refunded  the client keeps it with p_amount back, the deal completes
--   rejected       no refund, the payout is released
create function public.resolve_report(p_report uuid, p_outcome text, p_amount numeric, p_note text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_report public.deal_reports;
  v_deal public.deals;
  v_line text;
begin
  if not public.is_trusted() then
    raise exception 'Not allowed';
  end if;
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

  update public.deal_reports
    set status = p_outcome, refund_amount = case when p_outcome = 'part_refunded' then p_amount end,
        admin_note = nullif(left(trim(p_note), 1000), ''), resolved_at = now()
    where id = p_report;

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
$$;

-- the shopper can't ship while a cancel request is waiting
create or replace function public.set_deal_stage(p_deal uuid, p_stage public.deal_stage)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found or (v_deal.shopper_id <> (select auth.uid()) and not public.is_admin()) then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal is closed';
  end if;
  if p_stage <= v_deal.stage then
    raise exception 'A deal can only move forward';
  end if;
  if p_stage >= 'shipped' and v_deal.cancel_requested_at is not null then
    raise exception 'Answer the client''s cancel request first';
  end if;

  update public.deals set stage = p_stage where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'The deal is now: ' || initcap(p_stage::text) || '.');
end;
$$;

-- finishing: after Shipped, only completed (client, when delivered) or
-- refunded (admin, through a report); never while a report is open
create or replace function public.close_deal(p_deal uuid, p_outcome public.deal_status)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
begin
  select * into v_deal from public.deals where id = p_deal for update;
  if not found then
    raise exception 'Not allowed';
  end if;
  if v_deal.status <> 'active' then
    raise exception 'This deal is already closed';
  end if;
  if p_outcome <> 'completed' then
    raise exception 'To cancel, use Cancel. Refunds after shipping go through Report a problem.';
  end if;
  if v_deal.payout_hold then
    raise exception 'A problem report is open on this deal. Our team will decide first.';
  end if;
  if not public.is_admin() and not (v_deal.client_id = (select auth.uid()) and v_deal.stage = 'delivered') then
    raise exception 'Not allowed';
  end if;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'Deal finished. Thanks for using CouldItBeThisSWAG.');
  update public.deals set status = 'completed', end_reason = 'completed', closed_at = now() where id = p_deal;
end;
$$;

-- ------------------------------------------------------------------
-- Access: signed-in people only (each function checks who you are)
-- ------------------------------------------------------------------
revoke execute on function
  public.reason_label(text),
  public.cancel_deal(uuid, text),
  public.request_cancel(uuid, text),
  public.answer_cancel(uuid, boolean),
  public.report_problem(uuid, text, text),
  public.resolve_report(uuid, text, numeric, text)
from public, anon;
grant execute on function
  public.reason_label(text),
  public.cancel_deal(uuid, text),
  public.request_cancel(uuid, text),
  public.answer_cancel(uuid, boolean),
  public.report_problem(uuid, text, text),
  public.resolve_report(uuid, text, numeric, text)
to authenticated;
