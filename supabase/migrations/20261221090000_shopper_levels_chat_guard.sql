-- Shopper levels and the chat guard (HEIS, 21 Dec 2026).
-- - Every shopper can quote. Vetted is a badge clients can look for.
-- - Open deals at once: clients 5; new shoppers 10, vetted shoppers 20.
-- - Shoppers apply to be vetted once they meet the requirements; an admin approves.
-- - Pieces sourced: shoppers add photos of pieces they found (public bucket).
-- - Chat guard: contact details in a deal chat (phone, email, links,
--   @handles) are hidden, and those messages, plus talk of paying or
--   chatting outside the app, are flagged for our team.
-- - Strikes (given by an admin on a flag): 2 = quoting paused, 3 = suspended.
--   A shopper can appeal each strike once.

-- ------------------------------------------------------------------
-- New details on shoppers
-- ------------------------------------------------------------------
alter table public.shoppers
  add column portfolio text[] not null default '{}',  -- photos of pieces sourced (public links)
  add column vetting_applied_at timestamptz,          -- waiting for an admin to approve
  add column strikes integer not null default 0,
  add column quoting_paused boolean not null default false,
  add column suspended boolean not null default false;

alter table public.shoppers
  add constraint shoppers_portfolio_max check (coalesce(array_length(portfolio, 1), 0) <= 9);

-- "can this person act as a shopper?" Every shopper now, vetted or not,
-- unless quoting is paused or the account is suspended. (The old name is
-- kept so every rule that uses it follows.)
create or replace function public.is_vetted_shopper()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.shoppers
    where id = (select auth.uid()) and not quoting_paused and not suspended
  );
$$;

-- every shopper's card is public now (not only vetted), unless suspended
drop policy "shoppers: public cards" on public.shoppers;
create policy "shoppers: public cards" on public.shoppers
  for select to anon
  using (not suspended);
drop policy "shoppers: cards, own, admin" on public.shoppers;
create policy "shoppers: cards, own, admin" on public.shoppers
  for select to authenticated
  using (not suspended or id = (select auth.uid()) or public.is_admin());

-- shoppers edit their card and photos, never their level or record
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
    or new.flagged is distinct from old.flagged
    or new.vetting_applied_at is distinct from old.vetting_applied_at
    or new.strikes is distinct from old.strikes
    or new.quoting_paused is distinct from old.quoting_paused
    or new.suspended is distinct from old.suspended then
    raise exception 'Only an admin can change that';
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------------
-- Open deals: clients 5; shoppers 10 (new) or 20 (vetted)
-- ------------------------------------------------------------------
create or replace function public.check_open_deals()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cap integer;
begin
  if new.status <> 'active' then
    return new;
  end if;
  if (
    select count(*) from public.deals
    where client_id = new.client_id and status = 'active' and id <> new.id
  ) >= 5 then
    raise exception 'You already have 5 open deals. Finish one before accepting another quote.';
  end if;
  select case when vetted then 20 else 10 end into v_cap from public.shoppers where id = new.shopper_id;
  if (
    select count(*) from public.deals
    where shopper_id = new.shopper_id and status = 'active' and id <> new.id
  ) >= coalesce(v_cap, 10) then
    raise exception 'This shopper is fully booked right now. Pick another quote.';
  end if;
  return new;
end;
$$;

-- ------------------------------------------------------------------
-- Applying to be vetted
-- ------------------------------------------------------------------
create function public.apply_for_vetting()
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  s public.shoppers;
begin
  select * into s from public.shoppers where id = (select auth.uid()) for update;
  if not found then
    raise exception 'Shoppers only';
  end if;
  if s.vetted then
    raise exception 'You''re already vetted';
  end if;
  if s.vetting_applied_at is not null then
    raise exception 'Already sent. We''ll let you know.';
  end if;
  if s.photo_url is null
    or char_length(coalesce(s.bio, '')) < 20
    or coalesce(array_length(s.worlds, 1), 0) < 2
    or coalesce(array_length(s.portfolio, 1), 0) < 3
    or s.finds < 3
    or (s.rating_avg is not null and s.rating_avg < 4.5)
    or s.strikes > 0 then
    raise exception 'Finish the checklist first';
  end if;
  update public.shoppers set vetting_applied_at = now() where id = s.id;
end;
$$;

-- ------------------------------------------------------------------
-- Pieces sourced: a public bucket, one folder per shopper
-- ------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('sourced', 'sourced', true, 5242880,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;

create policy "sourced: add own" on storage.objects
  for insert to authenticated
  with check (bucket_id = 'sourced' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "sourced: change own" on storage.objects
  for update to authenticated
  using (bucket_id = 'sourced' and (storage.foldername(name))[1] = (select auth.uid())::text);

create policy "sourced: remove own" on storage.objects
  for delete to authenticated
  using (bucket_id = 'sourced' and (storage.foldername(name))[1] = (select auth.uid())::text);

-- ------------------------------------------------------------------
-- Chat guard
-- ------------------------------------------------------------------
create table public.chat_flags (
  id uuid primary key default gen_random_uuid(),
  deal_id uuid not null references public.deals (id) on delete cascade,
  message_id bigint,                       -- the message as it was saved (hidden parts as •••)
  sender_id uuid references public.profiles (id) on delete set null,
  original text not null,                  -- what they typed, for our team only
  reasons text[] not null default '{}',    -- phone, email, link, handle, words
  status text not null default 'open' check (status in ('open', 'dismissed', 'strike')),
  appeal text check (char_length(appeal) <= 500),
  appeal_status text check (appeal_status in ('open', 'kept', 'removed')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);

create index chat_flags_status_idx on public.chat_flags (status, created_at);

alter table public.chat_flags enable row level security;

-- our team sees all; a sender sees their own flags (to appeal a strike)
create policy "flags: admin and sender read" on public.chat_flags
  for select to authenticated
  using (public.is_admin() or sender_id = (select auth.uid()));

grant select on public.chat_flags to authenticated;

-- before a chat message is saved: hide contact details and note why
create function public.guard_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := new.body;
  v_reasons text[] := '{}';
  m text;
  digits integer;
begin
  if new.kind <> 'user' then
    return new;
  end if;

  -- emails
  if v_body ~* '[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}' then
    v_body := regexp_replace(v_body, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '•••', 'g');
    v_reasons := array_append(v_reasons, 'email');
  end if;

  -- links and web addresses
  if v_body ~* '(https?://|www\.)\S+|\m[a-z0-9-]+\.(com|net|org|co|io|me|ly|app|link|shop|store|uk)\M\S*' then
    v_body := regexp_replace(v_body, '(https?://|www\.)\S+', '•••', 'gi');
    v_body := regexp_replace(v_body, '\m[A-Za-z0-9-]+\.(com|net|org|co|io|me|ly|app|link|shop|store|uk)\M\S*', '•••', 'gi');
    v_reasons := array_append(v_reasons, 'link');
  end if;

  -- @handles
  if v_body ~ '(^|\s)@[A-Za-z0-9._]{2,}' then
    v_body := regexp_replace(v_body, '(^|\s)@[A-Za-z0-9._]{2,}', '\1•••', 'g');
    v_reasons := array_append(v_reasons, 'handle');
  end if;

  -- phone numbers: 8 to 15 digits, with or without spaces, dots or dashes
  -- (longer runs, like tracking numbers, are left alone)
  for m in select (regexp_matches(v_body, '\+?\d[\d\s().-]{6,}\d', 'g'))[1] loop
    digits := char_length(regexp_replace(m, '\D', '', 'g'));
    if digits between 8 and 15 then
      v_body := replace(v_body, m, '•••');
      if not 'phone' = any(v_reasons) then
        v_reasons := array_append(v_reasons, 'phone');
      end if;
    end if;
  end loop;

  -- talk of going outside the app (flagged, not hidden)
  if new.body ~* '\m(whatsapp|whats app|telegram|signal|snapchat|wechat|paypal|cash ?app|venmo|zelle|revolut|bank transfer|bitcoin|crypto|dm me|text me|call me|my number|outside the app|off the app|off app|pay me direct|pay direct|directly to me)\M' then
    v_reasons := array_append(v_reasons, 'words');
  end if;

  if array_length(v_reasons, 1) > 0 then
    insert into public.chat_flags (deal_id, message_id, sender_id, original, reasons)
    values (new.deal_id, new.id, new.sender_id, new.body, v_reasons);
    new.body := v_body;
  end if;
  return new;
end;
$$;

create trigger messages_guard before insert on public.messages
  for each row execute function public.guard_message();

-- after a flagged message: one reminder per deal, in the chat
create function public.remind_after_flag()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.kind = 'user'
    and exists (select 1 from public.chat_flags where message_id = new.id)
    and not exists (
      select 1 from public.messages
      where deal_id = new.deal_id and kind = 'system' and body like 'Keep chats and payments in the app%'
    ) then
    insert into public.messages (deal_id, sender_id, kind, body)
    values (new.deal_id, null, 'system',
      'Keep chats and payments in the app to stay protected. Contact details are hidden.');
  end if;
  return new;
end;
$$;

create trigger messages_remind after insert on public.messages
  for each row execute function public.remind_after_flag();

-- strikes follow from the count: 2 pauses quoting, 3 suspends
create function public.apply_strikes(p_shopper uuid, p_change integer)
returns void
language sql
security definer
set search_path = ''
as $$
  update public.shoppers
    set strikes = greatest(strikes + p_change, 0),
        quoting_paused = greatest(strikes + p_change, 0) >= 2,
        suspended = greatest(strikes + p_change, 0) >= 3
    where id = p_shopper;
$$;

-- admin: dismiss a flag, or give a strike (shoppers only)
create function public.decide_flag(p_flag uuid, p_strike boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.chat_flags;
begin
  if not public.is_trusted() then
    raise exception 'Not allowed';
  end if;
  select * into f from public.chat_flags where id = p_flag for update;
  if not found or f.status <> 'open' then
    raise exception 'Already decided';
  end if;
  if p_strike and not exists (select 1 from public.shoppers where id = f.sender_id) then
    raise exception 'Strikes are for shoppers. Dismiss this one.';
  end if;
  update public.chat_flags
    set status = case when p_strike then 'strike' else 'dismissed' end, decided_at = now()
    where id = p_flag;
  if p_strike then
    perform public.apply_strikes(f.sender_id, 1);
  end if;
end;
$$;

-- shopper: appeal a strike, once
create function public.appeal_flag(p_flag uuid, p_text text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.chat_flags;
begin
  select * into f from public.chat_flags where id = p_flag for update;
  if not found or f.sender_id <> (select auth.uid()) or f.status <> 'strike' then
    raise exception 'Not allowed';
  end if;
  if f.appeal_status is not null then
    raise exception 'You''ve already appealed this one';
  end if;
  if char_length(trim(coalesce(p_text, ''))) < 5 then
    raise exception 'Tell us what happened';
  end if;
  update public.chat_flags set appeal = left(trim(p_text), 500), appeal_status = 'open' where id = p_flag;
end;
$$;

-- admin: answer an appeal (removing the strike lifts its effect)
create function public.decide_appeal(p_flag uuid, p_remove boolean)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  f public.chat_flags;
begin
  if not public.is_trusted() then
    raise exception 'Not allowed';
  end if;
  select * into f from public.chat_flags where id = p_flag for update;
  if not found or f.appeal_status is distinct from 'open' then
    raise exception 'No appeal waiting';
  end if;
  update public.chat_flags
    set appeal_status = case when p_remove then 'removed' else 'kept' end
    where id = p_flag;
  if p_remove then
    perform public.apply_strikes(f.sender_id, -1);
  end if;
end;
$$;

revoke execute on function public.guard_message(), public.remind_after_flag(), public.apply_strikes(uuid, integer) from public, anon, authenticated;
revoke execute on function public.apply_for_vetting(), public.decide_flag(uuid, boolean), public.appeal_flag(uuid, text), public.decide_appeal(uuid, boolean) from public, anon;
grant execute on function public.apply_for_vetting(), public.decide_flag(uuid, boolean), public.appeal_flag(uuid, text), public.decide_appeal(uuid, boolean) to authenticated;
