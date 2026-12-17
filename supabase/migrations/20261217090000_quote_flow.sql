-- The quote flow.
-- - A quote is valid for 48 hours. If it isn't accepted by then it expires
--   (checked every hour). Accepting one quote declines the others on that
--   request (already the case in accept_quote).
-- - A shopper can renew their own expired quote (it gets a fresh 48 hours),
--   and editing a pending quote's price restarts its 48 hours too.
-- - When a client cancels a request, its waiting quotes are declined.
-- - Request photos: a private storage bucket, one folder per request
--   (<request id>/<file>). The client adds them; the client, shoppers who
--   can see the request, and admins can view them.

-- ------------------------------------------------------------------
-- Quotes expire
-- ------------------------------------------------------------------
alter type public.quote_status add value if not exists 'expired';

alter table public.quotes add column expires_at timestamptz not null default now() + interval '48 hours';
update public.quotes set expires_at = created_at + interval '48 hours';

-- the database sets the 48 hours, never the app
create function public.set_quote_expiry()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' then
    new.expires_at := now() + interval '48 hours';
  elsif new.status::text = 'pending' and (
      old.status::text = 'expired'
      or new.item_price is distinct from old.item_price
      or new.shopper_fee is distinct from old.shopper_fee
      or new.shipping is distinct from old.shipping
      or new.currency is distinct from old.currency
    ) then
    new.expires_at := now() + interval '48 hours';
  elsif not public.is_trusted() then
    new.expires_at := old.expires_at;
  end if;
  return new;
end;
$$;

create trigger quotes_expiry before insert or update on public.quotes
  for each row execute function public.set_quote_expiry();

-- shoppers can edit or withdraw a pending quote, and renew an expired one
create or replace function public.guard_quote()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_trusted() then
    return new;
  end if;
  if old.status::text = 'expired' then
    if new.status::text <> 'pending' then
      raise exception 'Renew the quote to send it again';
    end if;
    if not exists (
      select 1 from public.requests r
      where r.id = old.request_id and r.status in ('open', 'quoted')
    ) then
      raise exception 'This request is no longer open';
    end if;
  elsif old.status <> 'pending' then
    raise exception 'This quote can no longer be changed';
  elsif new.status::text not in ('pending', 'withdrawn') then
    raise exception 'Not allowed';
  end if;
  if new.request_id is distinct from old.request_id or new.shopper_id is distinct from old.shopper_id then
    raise exception 'Not allowed';
  end if;
  return new;
end;
$$;

-- accepting: the quote must still be valid
create or replace function public.accept_quote(p_quote uuid)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_quote public.quotes;
  v_request public.requests;
  v_deal uuid;
begin
  select * into v_quote from public.quotes where id = p_quote for update;
  if not found or v_quote.status <> 'pending' then
    raise exception 'This quote is no longer available';
  end if;
  if v_quote.expires_at < now() then
    raise exception 'This quote has expired. Ask the shopper to renew it.';
  end if;

  select * into v_request from public.requests where id = v_quote.request_id for update;
  if v_request.client_id <> (select auth.uid()) then
    raise exception 'Not allowed';
  end if;
  if v_request.status not in ('open', 'quoted') then
    raise exception 'This request is no longer open';
  end if;

  insert into public.deals (request_id, quote_id, client_id, shopper_id, title)
  values (v_request.id, v_quote.id, v_request.client_id, v_quote.shopper_id, v_request.title)
  returning id into v_deal;

  update public.quotes set status = 'accepted' where id = v_quote.id;
  update public.quotes set status = 'declined'
    where request_id = v_request.id and id <> v_quote.id and status::text in ('pending', 'expired');
  update public.requests set status = 'accepted' where id = v_request.id;

  insert into public.messages (deal_id, sender_id, kind, body)
  values (v_deal, null, 'system', 'Quote accepted. This chat is for this deal only.');

  return v_deal;
end;
$$;

-- the hourly check: quotes past their 48 hours expire
create function public.expire_quotes()
returns integer
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_count integer;
begin
  update public.quotes set status = 'expired'
  where status = 'pending' and expires_at < now();
  get diagnostics v_count = row_count;
  return v_count;
end;
$$;

revoke execute on function public.expire_quotes() from public, anon, authenticated;
select cron.schedule('expire-quotes', '15 * * * *', 'select public.expire_quotes()');

-- ------------------------------------------------------------------
-- Cancelling a request declines its waiting quotes
-- ------------------------------------------------------------------
create function public.on_request_cancelled()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'cancelled' and old.status <> 'cancelled' then
    update public.quotes set status = 'declined'
    where request_id = new.id and status::text in ('pending', 'expired');
  end if;
  return new;
end;
$$;

create trigger requests_cancelled after update of status on public.requests
  for each row execute function public.on_request_cancelled();

-- ------------------------------------------------------------------
-- Request photos
-- ------------------------------------------------------------------
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values ('request-photos', 'request-photos', false, 10485760,
        array['image/jpeg', 'image/png', 'image/webp', 'image/heic', 'image/heif'])
on conflict (id) do nothing;

-- the request a photo belongs to, from its folder name
-- (photo_deal() just reads a uuid folder name, so it works for both)

-- can the person calling see this request? (same as the requests rules)
create function public.can_see_request(p_request uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.requests r
    where r.id = p_request
      and (
        r.client_id = (select auth.uid())
        or public.is_admin()
        or (
          public.is_vetted_shopper()
          and r.status in ('open', 'quoted')
          and (r.shopper_id is null or r.shopper_id = (select auth.uid()))
        )
        or exists (
          select 1 from public.deals d
          where d.request_id = r.id and d.shopper_id = (select auth.uid())
        )
      )
  );
$$;

create policy "request photos: client adds" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'request-photos'
    and exists (
      select 1 from public.requests r
      where r.id = public.photo_deal(name)
        and r.client_id = (select auth.uid())
        and r.status = 'open'
    )
  );

create policy "request photos: who can see the request" on storage.objects
  for select to authenticated
  using (bucket_id = 'request-photos' and public.can_see_request(public.photo_deal(name)));

revoke execute on function public.can_see_request(uuid) from public, anon;
grant execute on function public.can_see_request(uuid) to authenticated;
