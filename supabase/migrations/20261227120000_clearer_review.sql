-- Clearer reviews (HEIS, 25 Dec 2026). A client whose request waits for our team
-- can fix the words. So nobody words their way around the check:
-- - our team sees what it said before, also when the new words are fine
-- - after two flagged versions of the same thing (or one we said no to), the
--   next one waits for our team even if its words are fine

-- What a client asked for with a flagged word in it: stopped, or sent to our team
create table public.request_wordings (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.profiles (id) on delete cascade,
  request_id uuid references public.requests (id) on delete cascade, -- null: never sent
  title text not null,
  brand text,
  notes text,
  link text,
  kind text,
  words text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index request_wordings_client_idx on public.request_wordings (client_id, created_at);
create index request_wordings_request_idx on public.request_wordings (request_id);
alter table public.request_wordings enable row level security;
revoke all on public.request_wordings from public, anon, authenticated;
grant select on public.request_wordings to authenticated;
create policy "request wordings: admin" on public.request_wordings for select to authenticated using (public.is_admin());

-- the earlier versions, for our team: [{"title", "brand", "notes", "link"}], oldest first
alter table public.request_reviews add column before jsonb not null default '[]';

-- keep one, once
create function public.keep_wording(p_client uuid, p_request uuid, p_title text, p_brand text, p_notes text, p_links text[], p_kind text, p_words text[])
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  update public.request_wordings w set request_id = coalesce(w.request_id, p_request)
  where w.client_id = p_client and w.created_at > now() - interval '7 days'
    and (w.request_id is null or w.request_id is not distinct from p_request)
    and (w.title, w.brand, w.notes, w.link, w.kind) is not distinct from (left(coalesce(p_title, ''), 200), p_brand, p_notes, p_links[1], p_kind);
  if not found then
    insert into public.request_wordings (client_id, request_id, title, brand, notes, link, kind, words)
    values (p_client, p_request, left(coalesce(p_title, ''), 200), p_brand, p_notes, p_links[1], p_kind, p_words);
  end if;
end;
$$;

-- what a request is about: its words, without the flagged ones and small ones
create function public.main_words(p_title text, p_brand text, p_flagged text[])
returns text[]
language sql
immutable
set search_path = ''
as $$
  select coalesce(array_agg(distinct x), '{}')
  from unnest(string_to_array(public.plain_words(coalesce(p_title, '') || ' ' || coalesce(p_brand, '')), ' ')) x
  where char_length(x) > 1
    and x <> all (string_to_array(array_to_string(p_flagged, ' '), ' '))
    and x not in ('the', 'and', 'for', 'of', 'with', 'in', 'an', 'new', 'real', 'mens', 'womens');
$$;

-- A client's flagged versions of the same thing in the last 7 days: of this
-- request, or of one with more than half the same words. Not the ones we approved.
create function public.earlier_wordings(p_client uuid, p_request uuid, p_title text, p_brand text)
returns setof public.request_wordings
language sql
stable
security definer
set search_path = ''
as $$
  select w.*
  from public.request_wordings w
  cross join lateral (select public.main_words(w.title, w.brand, w.words) as was, public.main_words(p_title, p_brand, w.words) as is_now) m
  cross join lateral (select array(select unnest(m.was) intersect select unnest(m.is_now)) as same) s
  where w.client_id = p_client
    and w.created_at > now() - interval '7 days'
    and not exists (select 1 from public.request_reviews v where v.request_id = w.request_id and v.decision = 'approved')
    and (
      w.request_id = p_request
      or (
        cardinality(s.same) * 2 > least(cardinality(m.was), cardinality(m.is_now))
        -- "jacket" alone doesn't make it the same thing
        and exists (
          select 1 from unnest(s.same) x
          where x !~ '^(t|tee|shirt|tshirt|hoodie|sweater|jacket|coat|jersey|kit|pants|jeans|shorts|cap|hat|beanie|socks|dress|skirt|scarf|shoe|sneaker|boot|bag|backpack|wallet|belt|watch|ring|necklace|chain|bracelet|poster|print|figure|toy|case|black|white|red|blue|green|grey|brown|pink|size|vintage)s?$'
        )
      )
    )
  order by w.id;
$$;

-- a third version, or a new version of one we said no to
create function public.keeps_rewording(p_client uuid, p_request uuid, p_title text, p_brand text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select count(*) >= 2 or coalesce(bool_or(exists (
    select 1 from public.request_reviews v where v.request_id = e.request_id and v.decision = 'declined')), false)
  from public.earlier_wordings(p_client, p_request, p_title, p_brand) e;
$$;

-- same as before, and someone who keeps rewording waits for our team
create or replace function public.check_new_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v jsonb := public.check_words(new.title, new.brand, new.notes, new.links, new.kind, new.world, new.product_id);
begin
  if v ->> 'result' = 'stop' and coalesce(current_setting('app.ask_team', true), '') <> '1' then
    raise exception 'We can''t source this item.' using errcode = 'P0451';
  end if;
  new.status := case when v ->> 'result' = 'ok' and not public.keeps_rewording(new.client_id, new.id, new.title, new.brand)
    then 'open' else 'review' end::public.request_status;
  return new;
end;
$$;

create or replace function public.check_changed_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  -- our own functions and admins never come through here with new words
  if (new.title, new.brand, new.notes, new.links, new.kind, new.world, new.product_id)
    is not distinct from (old.title, old.brand, old.notes, old.links, old.kind, old.world, old.product_id) then
    return new;
  end if;
  if old.status <> 'review' then
    raise exception 'Shoppers can see this request now. Cancel it and send a new one.';
  end if;
  if new.status = 'review' and public.check_words(new.title, new.brand, new.notes, new.links, new.kind, new.world, new.product_id) ->> 'result' = 'ok'
    and not public.keeps_rewording(new.client_id, new.id, new.title, new.brand) then
    new.status := 'open';
    new.opened_at := now(); -- new to shoppers from now
    new.kept_at := now();
  end if;
  return new;
end;
$$;

-- keep the reason and the earlier versions for our team, and tell them
create or replace function public.note_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_words text[] := '{}';
  v_before jsonb;
begin
  if new.status not in ('review', 'open') then
    return null;
  end if;
  if tg_op = 'UPDATE' and (new.status, new.title, new.brand, new.notes, new.links, new.kind, new.world)
    is not distinct from (old.status, old.title, old.brand, old.notes, old.links, old.kind, old.world) then
    return null;
  end if;
  if new.status = 'review' then
    v_words := array(select jsonb_array_elements_text(
      public.check_words(new.title, new.brand, new.notes, new.links, new.kind, new.world, new.product_id) -> 'words'));
    if v_words <> '{}' then
      perform public.keep_wording(new.client_id, new.id, new.title, new.brand, new.notes, new.links, new.kind, v_words);
    end if;
  end if;
  select coalesce(jsonb_agg(jsonb_build_object('title', e.title, 'brand', e.brand, 'notes', e.notes, 'link', e.link) order by e.id), '[]') into v_before
  from (
    select * from public.earlier_wordings(new.client_id, new.id, new.title, new.brand) w
    where (w.title, w.brand, w.notes, w.link, w.kind) is distinct from (new.title, new.brand, new.notes, new.links[1], new.kind)
    order by w.id desc limit 5
  ) e;
  if new.status = 'open' and v_before = '[]' then
    return null; -- an everyday request
  end if;
  insert into public.request_reviews (request_id, words, asked, before)
  values (new.id, v_words, coalesce(current_setting('app.ask_team', true), '') = '1', v_before)
  on conflict (request_id) do update set words = excluded.words, before = excluded.before;
  if tg_op = 'INSERT' and new.status = 'review' then
    perform public.push_team('Request to check', left(new.title, 80), '/admin/reviews', 'check-' || new.id);
  end if;
  return null;
end;
$$;
drop trigger requests_note_review on public.requests;
create trigger requests_note_review after insert or update of title, brand, notes, links, kind, world on public.requests
  for each row execute function public.note_review();

-- same as before, and it keeps what was stopped
create or replace function public.send_request(p_request jsonb, p_ask boolean default false)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  r public.requests := jsonb_populate_record(null::public.requests, p_request);
  v jsonb;
  v_out public.requests;
begin
  if v_me is null then
    raise exception 'Sign in first.';
  end if;
  v := public.check_words(r.title, r.brand, r.notes, r.links, r.kind, r.world, r.product_id);
  if v ->> 'result' = 'stop' and not coalesce(p_ask, false) then
    insert into public.stopped_requests (client_id, title, words)
    values (v_me, left(coalesce(r.title, ''), 200), array(select jsonb_array_elements_text(v -> 'words')));
    perform public.keep_wording(v_me, null, r.title, r.brand, r.notes, r.links, r.kind, array(select jsonb_array_elements_text(v -> 'words')));
    return jsonb_build_object('stopped', true);
  end if;
  perform set_config('app.ask_team', case when v ->> 'result' = 'stop' then '1' else '' end, true);
  insert into public.requests (client_id, title, world, kind, fit, need_by, brand, size, condition, budget, currency, links, notes, ship_to, shopper_id, product_id)
  values (v_me, r.title, r.world, r.kind, r.fit, r.need_by, r.brand, r.size, coalesce(r.condition, 'any'), r.budget, coalesce(r.currency, 'CAD'),
    coalesce(r.links, '{}'), r.notes, r.ship_to, r.shopper_id, r.product_id)
  returning * into v_out;
  perform set_config('app.ask_team', '', true);
  return jsonb_build_object('id', v_out.id, 'status', v_out.status);
end;
$$;

-- same as before, and for one that was reworded and is live
create or replace function public.decide_request(p_request uuid, p_ok boolean, p_seen timestamptz default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  r public.requests;
begin
  if not public.is_admin() then
    raise exception 'Not allowed';
  end if;
  if p_ok is null then
    raise exception 'Pick an answer.';
  end if;
  select * into r from public.requests where id = p_request for update;
  if not found then
    raise exception 'This request is gone.';
  end if;
  if r.status = 'review' then
    if p_seen is not null and r.updated_at <> p_seen then
      raise exception 'The client just changed this. Look again.';
    end if;
    update public.request_reviews set decision = case when p_ok then 'approved' else 'declined' end, decided_at = now() where request_id = r.id;
    if p_ok then
      update public.requests set status = 'open', opened_at = now(), kept_at = now() where id = r.id;
    else
      update public.requests set status = 'declined' where id = r.id;
    end if;
  elsif exists (select 1 from public.request_flags f where f.request_id = r.id and f.status = 'open') then
    if not p_ok then
      if r.status = 'accepted' then
        raise exception 'A quote was already accepted. Look at the deal instead.';
      end if;
      if r.status in ('open', 'quoted') then
        update public.requests set status = 'declined' where id = r.id;
        update public.quotes set status = 'declined' where request_id = r.id and status in ('pending', 'expired');
      end if;
    end if;
    update public.request_flags set status = case when p_ok then 'fine' else 'removed' end, decided_at = now() where request_id = r.id and status = 'open';
    update public.request_reviews set decision = case when p_ok then 'approved' else 'declined' end, decided_at = now()
      where request_id = r.id and decision is null;
    if p_ok then
      return; -- nothing changed for the client
    end if;
  -- reworded until the check let it through: our team can still take it down
  elsif r.status in ('open', 'quoted')
    and exists (select 1 from public.request_reviews v where v.request_id = r.id and v.decision is null and v.before <> '[]') then
    update public.request_reviews set decision = case when p_ok then 'approved' else 'declined' end, decided_at = now() where request_id = r.id;
    if p_ok then
      return;
    end if;
    update public.requests set status = 'declined' where id = r.id;
    update public.quotes set status = 'declined' where request_id = r.id and status in ('pending', 'expired');
  else
    raise exception 'Already decided';
  end if;
  begin
    perform public.queue_push(r.client_id, 'client',
      case when p_ok then 'Your request is live' else 'We can''t source this item' end,
      left(r.title, 80) || case when p_ok then ' · Shoppers can now send quotes' else '' end,
      '/orders', 'request-' || r.id, r.id, 'quotes');
  exception when others then
    raise warning 'push: %', sqlerrm;
  end;
end;
$$;

revoke execute on function public.keep_wording(uuid, uuid, text, text, text, text[], text, text[]), public.main_words(text, text, text[]),
  public.earlier_wordings(uuid, uuid, text, text), public.keeps_rewording(uuid, uuid, text, text) from public, anon, authenticated;
