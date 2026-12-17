-- 1. A shopper who declines a cancel request must say why (a reason from a
--    short list, plus an optional note). It's posted in the chat.
-- 2. Report a problem can include photos (up to 5). They're stored
--    privately: only the deal's client and shopper, and admins, can see them.
-- 3. More fairness on cancel requests:
--    - the shopper has 24 hours to answer, or the deal cancels by itself
--      (full refund); checked every hour
--    - the client can withdraw a request while it's waiting
--    - one cancel request per stage
--    - after a decline, the client can ask our team to review it, once;
--      the deal is paused until an admin decides

-- ------------------------------------------------------------------
-- New details on deals
-- ------------------------------------------------------------------
alter table public.deals
  add column last_request_stage public.deal_stage,  -- the stage the last cancel request was made at
  add column cancel_declined_at timestamptz,         -- the shopper declined the last request
  add column escalated_at timestamptz,               -- the client asked our team to review
  add column escalation_done_at timestamptz;         -- an admin decided it

-- ------------------------------------------------------------------
-- Reason labels: add the decline reasons
-- ------------------------------------------------------------------
create or replace function public.reason_label(p_reason text)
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
    when 'already_bought' then 'Already bought and can''t be returned'
    when 'already_checked' then 'Already checked and about to ship'
    else 'Other'
  end;
$$;

-- ------------------------------------------------------------------
-- Answering a cancel request: declining needs a reason
-- ------------------------------------------------------------------
drop function public.answer_cancel(uuid, boolean);

create function public.answer_cancel(p_deal uuid, p_accept boolean, p_reason text default null, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_me uuid := (select auth.uid());
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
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
$$;

-- ------------------------------------------------------------------
-- Report photos: a private storage bucket, one folder per deal
-- (files are saved as <deal id>/<file name>)
-- ------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('report-photos', 'report-photos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;

-- the deal a photo belongs to, from its folder name (null if it isn't one)
create function public.photo_deal(p_name text)
returns uuid
language plpgsql
immutable
set search_path = ''
as $$
begin
  return split_part(p_name, '/', 1)::uuid;
exception when others then
  return null;
end;
$$;

-- the client can add photos to a shipped deal that has no report yet
create function public.can_add_report_photo(p_name text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.deals d
    where d.id = public.photo_deal(p_name)
      and d.client_id = (select auth.uid())
      and d.stage >= 'shipped'
      and d.status in ('active', 'completed')
      and not exists (select 1 from public.deal_reports r where r.deal_id = d.id)
  );
$$;

create policy "report photos: client adds" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'report-photos' and public.can_add_report_photo(name));

create policy "report photos: deal members and admin see" on storage.objects
  for select to authenticated
  using (
    bucket_id = 'report-photos'
    and (public.is_deal_member(public.photo_deal(name)) or public.is_admin())
  );

-- ------------------------------------------------------------------
-- Report a problem: now with photos
-- ------------------------------------------------------------------
drop function public.report_problem(uuid, text, text);

create function public.report_problem(p_deal uuid, p_kind text, p_note text, p_photos text[] default '{}')
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_photos text[] := coalesce(p_photos, '{}');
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
  if cardinality(v_photos) > 5 then
    raise exception 'Up to 5 photos';
  end if;
  if exists (select 1 from unnest(v_photos) p where public.photo_deal(p) is distinct from p_deal) then
    raise exception 'Those photos aren''t from this deal';
  end if;

  insert into public.deal_reports (deal_id, client_id, kind, note, photos)
  values (p_deal, v_deal.client_id, p_kind, nullif(left(trim(p_note), 1000), ''), v_photos);
  update public.deals set payout_hold = true where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The client reported a problem: ' || public.reason_label(p_kind) ||
    case when cardinality(v_photos) > 0 then ' (' || cardinality(v_photos) || ' photo' ||
      case when cardinality(v_photos) > 1 then 's' else '' end || ')' else '' end ||
    '. The deal is on hold until our team decides.');
end;
$$;

-- ------------------------------------------------------------------
-- Cancel requests: one per stage
-- ------------------------------------------------------------------
create or replace function public.request_cancel(p_deal uuid, p_reason text)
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
  if v_deal.last_request_stage = v_deal.stage then
    raise exception 'You can ask to cancel once per stage.';
  end if;
  if v_deal.escalated_at is not null and v_deal.escalation_done_at is null then
    raise exception 'Our team is already reviewing this deal.';
  end if;
  if p_reason not in ('changed_mind', 'found_elsewhere', 'too_slow', 'other') then
    raise exception 'Choose a reason';
  end if;

  update public.deals
    set cancel_request_reason = p_reason, cancel_requested_at = now(),
        last_request_stage = v_deal.stage, cancel_declined_at = null
    where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The client asked to cancel: ' || public.reason_label(p_reason) ||
    '. The shopper has 24 hours to answer, or the deal cancels automatically.');
end;
$$;

-- the client takes back a waiting request (it still counts for this stage)
create function public.withdraw_cancel(p_deal uuid)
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
  if v_deal.status <> 'active' or v_deal.cancel_requested_at is null then
    raise exception 'There''s no cancel request to withdraw';
  end if;
  update public.deals set cancel_request_reason = null, cancel_requested_at = null where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system', 'The client withdrew the cancel request. The deal carries on.');
end;
$$;

-- after a decline, the client asks our team to review it (once per deal)
create function public.escalate_cancel(p_deal uuid)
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
  if v_deal.status <> 'active' or v_deal.stage >= 'shipped' then
    raise exception 'This deal can no longer be reviewed for a cancel';
  end if;
  if v_deal.cancel_declined_at is null then
    raise exception 'You can ask for a review after the shopper declines';
  end if;
  if v_deal.escalated_at is not null then
    raise exception 'You''ve already asked our team to review this deal';
  end if;
  update public.deals set escalated_at = now() where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The client asked our team to review the declined cancel. The deal is paused until we decide.');
end;
$$;

-- admin: decide a review (cancel with a refund, or the deal carries on)
create function public.resolve_escalation(p_deal uuid, p_cancel boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal public.deals;
  v_note text := nullif(left(trim(coalesce(p_note, '')), 300), '');
begin
  if not public.is_trusted() then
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
      'Our team reviewed it: deal cancelled, refund to the client.' || coalesce(' "' || v_note || '"', ''));
    update public.deals
      set escalation_done_at = now(), status = 'cancelled', end_reason = 'admin',
          ended_by = (select auth.uid()), closed_at = now()
      where id = p_deal;
  else
    insert into public.messages (deal_id, sender_id, kind, body)
    values (p_deal, null, 'system',
      'Our team reviewed it: the deal carries on.' || coalesce(' "' || v_note || '"', ''));
    update public.deals set escalation_done_at = now() where id = p_deal;
  end if;
end;
$$;

-- stages are paused while a cancel request or a review is waiting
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
  if v_deal.cancel_requested_at is not null then
    raise exception 'The client asked to cancel. Agree or decline first.';
  end if;
  if v_deal.escalated_at is not null and v_deal.escalation_done_at is null then
    raise exception 'Our team is reviewing a cancel on this deal. Please wait for our decision.';
  end if;
  if p_stage <= v_deal.stage then
    raise exception 'A deal can only move forward';
  end if;

  update public.deals
    set stage = p_stage,
        delivered_at = case when p_stage = 'delivered' then now() else delivered_at end
    where id = p_deal;
  insert into public.messages (deal_id, sender_id, kind, body)
  values (p_deal, null, 'system',
    'The deal is now: ' || initcap(p_stage::text) || '.' ||
    case when p_stage = 'delivered'
      then ' It finishes automatically in 3 days unless a problem is reported.'
      else '' end);
end;
$$;

-- unanswered cancel requests: after 24 hours the deal cancels by itself
create function public.auto_cancel_requests()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_deal record;
  v_count integer := 0;
begin
  for v_deal in
    select id, cancel_request_reason from public.deals
    where status = 'active'
      and cancel_requested_at < now() - interval '24 hours'
    for update skip locked
  loop
    insert into public.messages (deal_id, sender_id, kind, body)
    values (v_deal.id, null, 'system',
      'The shopper didn''t answer within 24 hours, so the deal is cancelled. Full refund to the client.');
    update public.deals
      set status = 'cancelled', end_reason = v_deal.cancel_request_reason, closed_at = now(),
          cancel_request_reason = null, cancel_requested_at = null
      where id = v_deal.id;
    v_count := v_count + 1;
  end loop;
  return v_count;
end;
$$;

revoke execute on function public.auto_cancel_requests() from public, anon, authenticated;
select cron.schedule('auto-cancel-requests', '30 * * * *', 'select public.auto_cancel_requests()');

-- ------------------------------------------------------------------
-- Access: signed-in people only
-- ------------------------------------------------------------------
revoke execute on function
  public.withdraw_cancel(uuid),
  public.escalate_cancel(uuid),
  public.resolve_escalation(uuid, boolean, text),
  public.answer_cancel(uuid, boolean, text, text),
  public.report_problem(uuid, text, text, text[]),
  public.photo_deal(text),
  public.can_add_report_photo(text)
from public, anon;
grant execute on function
  public.withdraw_cancel(uuid),
  public.escalate_cancel(uuid),
  public.resolve_escalation(uuid, boolean, text),
  public.answer_cancel(uuid, boolean, text, text),
  public.report_problem(uuid, text, text, text[]),
  public.photo_deal(text),
  public.can_add_report_photo(text)
to authenticated;
