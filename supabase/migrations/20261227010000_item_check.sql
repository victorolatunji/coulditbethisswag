-- Items we can't source (HEIS, 25 Dec 2026). Every request is checked when the
-- client sends it, before any shopper sees it:
-- - clearly not allowed (asking for a copy, a real gun): not sent. The client
--   can ask our team to look at it instead.
-- - not sure (a gun on a T-shirt, the word "replica"): it waits for our team.
-- - anything else: goes to shoppers as before.
-- A piece started from our app skips the check of its name: we approved it.
-- Shoppers can also tell us about a request that isn't allowed.

-- ------------------------------------------------------------------
-- The words, edited in admin
-- ------------------------------------------------------------------
-- small letters, no accents or signs, one space between words
create function public.plain_words(p_text text)
returns text
language sql
immutable
set search_path = ''
as $$
  select btrim(regexp_replace(
    regexp_replace(lower(normalize(coalesce(p_text, ''), NFKD)), '[\u0300-\u036f\u200b-\u200f\u2060\ufeff\u00ad''’‘`´]', '', 'g'),
    '[^[:alnum:]]+', ' ', 'g'));
$$;

create table public.item_words (
  phrase text primary key check (phrase = public.plain_words(phrase) and char_length(phrase) between 2 and 60),
  -- copy:  asking for a fake. Not sent, whatever the piece is.
  -- stop:  not sent, unless it's clothes, art or merch: then it waits for our team
  -- check: waits for our team
  -- fine:  never a problem, even with one of the words above in it
  level text not null check (level in ('copy', 'stop', 'check', 'fine')),
  created_at timestamptz not null default now()
);
-- whatever our team types is kept in that form ("AK-47" as "ak 47")
create function public.tidy_word()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.phrase := public.plain_words(new.phrase);
  return new;
end;
$$;
create trigger item_words_tidy before insert on public.item_words
  for each row execute function public.tidy_word();
alter table public.item_words enable row level security;
revoke all on public.item_words from public, anon, authenticated;
grant select, insert, delete on public.item_words to authenticated;
create policy "item words: admin" on public.item_words
  for all to authenticated using (public.is_admin()) with check (public.is_admin());

-- to start: what Stripe doesn't allow, or only with extra checks
-- (stripe.com/legal/restricted-businesses, read 25 Dec 2026)
insert into public.item_words (level, phrase)
select 'copy', unnest(array[
  'replica', 'fake', 'counterfeit', 'knockoff', 'knock off', 'superfake', 'super fake', 'superclone', 'super clone',
  '1 1 replica', '1 1 rep', '1 1 copy', '1 1 fake', '1 1 quality', '1 to 1 copy', 'fake version', 'replica version', 'rep version', 'fake one', 'replica one',
  'high quality replica', 'good replica', 'best replica', 'good fake', 'best fake', 'cheap fake', 'cheap replica', 'budget rep', 'good rep', 'best rep',
  'first copy', 'master copy', 'mirror copy', 'mirror quality', 'top quality copy', 'aaa quality', 'aaa grade', 'aaa copy',
  'unauthorized authentic', 'unauthorised authentic', 'not authentic', 'non authentic', 'doesnt have to be authentic', 'doesnt need to be authentic',
  'doesnt have to be real', 'doesnt need to be real'
])
union all
select 'stop', unnest(array[
  'real gun', 'handgun', 'firearm', 'glock', 'ghost gun', 'live ammo', 'ammunition', 'gun silencer', 'hand grenade', 'explosives',
  'pepper spray', 'stun gun', 'taser', 'brass knuckles', 'switchblade', 'butterfly knife',
  'cocaine', 'heroin', 'crystal meth', 'methamphetamine', 'mdma', 'fentanyl', 'ketamine', 'lsd', 'magic mushroom', 'marijuana', 'cannabis', 'thc',
  'vape', 'e cigarette', 'e liquid', 'nicotine', 'cigarette', 'cigar', 'zyn', 'snus',
  'ozempic', 'adderall', 'xanax', 'oxycodone', 'viagra', 'steroid', 'botox',
  'gift card', 'prepaid card', 'fake id', 'fake passport', 'fake licence', 'fake license', 'fake money', 'counterfeit money',
  'rhino horn', 'elephant ivory', 'stolen'
])
union all
select 'check', unnest(array[
  'gun', 'rifle', 'pistol', 'revolver', 'shotgun', 'ak 47', 'ar 15', 'bullet', 'ammo', 'grenade', 'bomb', 'airsoft', 'bb gun',
  'knife', 'knives', 'sword', 'katana', 'machete', 'fireworks',
  'drug', 'weed', 'bong', 'cbd', 'tobacco', 'reps', 'dupe', 'bootleg', 'dhgate', 'pandabuy', 'weidian', 'yupoo',
  'vodka', 'whisky', 'whiskey', 'tequila', 'bottle of wine', 'gold bar', 'bullion', 'loose diamond',
  'sex toy', 'vibrator', 'live animal', 'real ivory', 'passport', 'drivers license', 'drivers licence', 'driving licence'
])
union all
select 'fine', unnest(array[
  'margiela replica', 'fake london', 'fake fur', 'fake leather', 'gun metal', 'guns n roses', 'guns and roses', 'glue gun',
  'passport holder', 'passport cover', 'passport case', 'passport wallet', 'cigarette pants', 'cigarette trousers', 'cigarette jeans',
  'bullet bag', 'knife pleat', 'bath bomb'
]);

-- ------------------------------------------------------------------
-- The check
-- ------------------------------------------------------------------
-- one phrase as a pattern: with or without an s, and "ak 47" finds "ak47" too
create function public.word_pattern(p_phrase text)
returns text
language sql
immutable
set search_path = ''
as $$
  select '(?<= )' || regexp_replace(regexp_replace(p_phrase, '([a-z]) ([0-9])', '\1 ?\2', 'g'), '([0-9]) ([a-z])', '\1 ?\2', 'g') || '(s|es)?(?= )';
$$;

-- What a request asks for: {"result": "ok" | "check" | "stop", "words": [...]}
create function public.check_words(p_title text, p_brand text, p_notes text, p_links text[], p_kind text, p_world text, p_product text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_brand text := public.plain_words(p_brand);
  -- the brand on both sides, so "Replica" by "Maison Margiela" reads as its name
  v_name text := ' ' || v_brand || ' ' || public.plain_words(p_title) || ' ' || v_brand || ' ';
  v_notes text := ' ' || public.plain_words(p_notes) || ' ';
  v_links text := ' ' || public.plain_words(array_to_string(p_links, ' ')) || ' ';
  v_soft_name boolean; -- the name itself says it's a print, a jersey, a toy...
  v_soft boolean;      -- so it may only sound like something we can't source
  v_no text;
  w record;
  v_pat text;
  v_words text[] := '{}';
  v_result text := 'ok';
  v_hit text;
begin
  v_soft_name := v_name ~ ' (t shirt|tshirt|tee|shirt|hoodie|sweater|sweatshirt|crewneck|jacket|coat|jersey|kit|pants|jeans|shorts|cap|hat|beanie|socks|dress|skirt|scarf|helmet|belt|trophy|prop|costume|cosplay|figure|figurine|toy|lego|bearbrick|print|poster|painting|sculpture|artwork|art|canvas|photo|book|magazine|manga|comic|album|vinyl|cd|sticker|pin|patch|keychain|keyring|necklace|pendant|chain|charm|ring|earring|merch|skateboard|deck|rug|mug|pillow|case|holder|candle|card)s? ';
  v_soft := v_soft_name
    or p_kind in ('shoes', 'clothing', 'bag', 'watch', 'jewellery')
    or p_world in ('art', 'anime', 'cosplay', 'collectibles');

  -- a piece from our app, as it is there
  if exists (
    select 1 from public.items i
    where i.id::text = p_product and i.state = 'published'
      and public.plain_words(i.name) = public.plain_words(p_title)
      and v_brand in ('', public.plain_words(i.brand))
  ) then
    v_name := ' ';
  end if;

  -- take out what's fine
  for w in select i.phrase from public.item_words i where i.level = 'fine' order by char_length(i.phrase) desc loop
    v_pat := public.word_pattern(w.phrase);
    v_name := regexp_replace(v_name, v_pat, '', 'g');
    v_notes := regexp_replace(v_notes, v_pat, '', 'g');
    v_links := regexp_replace(v_links, v_pat, '', 'g');
  end loop;
  -- and "no fakes", "I don't want a replica"
  v_no := '(?<= )(no|not|non|never|without|avoid|dont|doesnt|isnt|wont|zero)( (a|an|any|the|want|wanting|accept|accepting|interested|in|into|looking|for|be|buy|buying|send|sell|me|you|or|and|copy|copies|knockoffs?|counterfeits?|bootlegs?|dupes?|reps?|fakes?|replicas?))* (knockoff|counterfeit|bootleg|dupe|rep|fake|replica)s?(?= )(?! (is|are|ok|okay|fine|id|passport|money))';
  v_name := regexp_replace(v_name, v_no, '', 'g');
  v_notes := regexp_replace(v_notes, v_no, '', 'g');

  for w in select i.phrase, i.level from public.item_words i where i.level <> 'fine' loop
    v_pat := public.word_pattern(w.phrase);
    v_hit := null;
    if v_name ~ v_pat then
      v_hit := case
        when w.level = 'check' then 'check'
        -- a few words that ask for a copy are clear; one word can be a name
        when w.level = 'copy' and w.phrase ~ ' ' then 'stop'
        when w.level = 'copy' then case when v_soft_name or p_world in ('art', 'anime', 'cosplay', 'collectibles') then 'check' else 'stop' end
        when v_soft then 'check'
        else 'stop' end;
    elsif v_notes ~ v_pat then
      v_hit := case when w.level = 'copy' and w.phrase ~ ' ' then 'stop' else 'check' end;
    elsif v_links ~ v_pat then
      v_hit := 'check'; -- a link's words are the shop's, not the client's
    end if;
    if v_hit is not null then
      v_words := v_words || w.phrase;
      v_result := case when 'stop' in (v_hit, v_result) then 'stop' else 'check' end;
    end if;
  end loop;
  return jsonb_build_object('result', v_result, 'words', to_jsonb((select coalesce(array_agg(x order by x), '{}') from unnest(v_words) x)));
end;
$$;

-- ------------------------------------------------------------------
-- What our team sees
-- ------------------------------------------------------------------
-- requests that went to our team: why, and what we said
create table public.request_reviews (
  request_id uuid primary key references public.requests (id) on delete cascade,
  words text[] not null default '{}',
  asked boolean not null default false, -- it was stopped, and the client asked our team
  decision text check (decision in ('approved', 'declined')),
  created_at timestamptz not null default now(),
  decided_at timestamptz
);
-- the ones that were stopped (never sent): to notice someone who keeps trying
create table public.stopped_requests (
  id bigint generated always as identity primary key,
  client_id uuid not null references public.profiles (id) on delete cascade,
  title text not null,
  words text[] not null default '{}',
  created_at timestamptz not null default now()
);
create index stopped_requests_client_idx on public.stopped_requests (client_id, created_at);
-- a shopper told us a request isn't allowed
create table public.request_flags (
  id uuid primary key default gen_random_uuid(),
  request_id uuid not null references public.requests (id) on delete cascade,
  shopper_id uuid not null references public.shoppers (id) on delete cascade,
  note text check (char_length(note) <= 300),
  status text not null default 'open' check (status in ('open', 'fine', 'removed')),
  created_at timestamptz not null default now(),
  decided_at timestamptz,
  unique (request_id, shopper_id)
);
create index request_flags_open_idx on public.request_flags (request_id) where status = 'open';

alter table public.request_reviews enable row level security;
alter table public.stopped_requests enable row level security;
alter table public.request_flags enable row level security;
revoke all on public.request_reviews, public.stopped_requests, public.request_flags from public, anon, authenticated;
grant select on public.request_reviews, public.stopped_requests, public.request_flags to authenticated;
create policy "request reviews: admin" on public.request_reviews for select to authenticated using (public.is_admin());
create policy "stopped requests: admin" on public.stopped_requests for select to authenticated using (public.is_admin());
create policy "request flags: admin, own" on public.request_flags
  for select to authenticated using (public.is_admin() or shopper_id = (select auth.uid()));

-- tell our team's phones
create function public.push_team(p_title text, p_body text, p_path text, p_tag text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_admin uuid;
begin
  for v_admin in select id from public.profiles where role = 'admin' loop
    perform public.queue_push(v_admin, 'own', p_title, p_body, p_path, p_tag, null, 'team');
  end loop;
exception when others then
  raise warning 'push: %', sqlerrm; -- never stop the step itself
end;
$$;

-- ------------------------------------------------------------------
-- When a request is sent or changed
-- ------------------------------------------------------------------
create function public.check_new_request()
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
  new.status := case when v ->> 'result' = 'ok' then 'open' else 'review' end::public.request_status;
  return new;
end;
$$;
create trigger requests_words before insert on public.requests
  for each row execute function public.check_new_request();

-- A client can change a request while it waits for our team. Once shoppers
-- see it, what it asks for stays as it is.
create function public.check_changed_request()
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
  if new.status = 'review' and public.check_words(new.title, new.brand, new.notes, new.links, new.kind, new.world, new.product_id) ->> 'result' = 'ok' then
    new.status := 'open';
    new.opened_at := now(); -- new to shoppers from now
    new.kept_at := now();
  end if;
  return new;
end;
$$;
create trigger requests_words_changed before update of title, brand, notes, links, kind, world, product_id on public.requests
  for each row execute function public.check_changed_request();

-- keep the reason for our team, and tell them
create function public.note_review()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_words text[] := array(select jsonb_array_elements_text(
    public.check_words(new.title, new.brand, new.notes, new.links, new.kind, new.world, new.product_id) -> 'words'));
begin
  insert into public.request_reviews (request_id, words, asked)
  values (new.id, v_words, coalesce(current_setting('app.ask_team', true), '') = '1')
  on conflict (request_id) do update set words = excluded.words;
  if tg_op = 'INSERT' then
    perform public.push_team('Request to check', left(new.title, 80), '/admin/reviews', 'check-' || new.id);
  end if;
  return null;
end;
$$;
create trigger requests_note_review after insert or update of title, brand, notes, links on public.requests
  for each row when (new.status::text = 'review') execute function public.note_review();

-- same as before, except it can also be changed or cancelled while our team
-- looks, and one we didn't approve can be put away
create or replace function public.guard_request()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_trusted() then
    return new;
  end if;
  if old.status not in ('open', 'quoted', 'review')
    and not (old.status = 'declined' and new.status = 'cancelled') then
    raise exception 'This request can no longer be changed';
  end if;
  if new.status is distinct from old.status and new.status <> 'cancelled' then
    raise exception 'You can only cancel a request';
  end if;
  if new.client_id is distinct from old.client_id then
    raise exception 'Not allowed';
  end if;
  return new;
end;
$$;

drop policy "requests: create own" on public.requests;
create policy "requests: create own" on public.requests
  for insert to authenticated
  with check (client_id = (select auth.uid()) and status in ('open', 'review'));

drop policy "request photos: client adds" on storage.objects;
create policy "request photos: client adds" on storage.objects
  for insert to authenticated
  with check (
    bucket_id = 'request-photos'
    and exists (
      select 1 from public.requests r
      where r.id = public.photo_deal(name)
        and r.client_id = (select auth.uid())
        and r.status in ('open', 'review')
    )
  );

-- Shoppers hear about a request once it's open to them: when it's sent, or
-- when our team lets it through.
create or replace function public.push_on_request()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'open' then
    if new.shopper_id is null then
      perform public.push_open_requests();
    elsif new.shopper_id <> new.client_id then
      -- sent to one shopper. No client name: the app only shows it once there's a deal.
      perform public.queue_push(new.shopper_id, 'shopper', 'New request for you', new.title,
        '/shopper/requests', 'request-' || new.id, new.id, 'requests');
    end if;
  end if;
  if tg_op = 'INSERT' then
    delete from public.request_drafts where user_id = new.client_id; -- it's sent now
  end if;
  return null;
exception when others then
  raise warning 'push: %', sqlerrm;
  return null;
end;
$$;
create trigger requests_push_opened after update on public.requests
  for each row when (old.status::text = 'review' and new.status::text = 'open') execute function public.push_on_request();

-- ------------------------------------------------------------------
-- Steps
-- ------------------------------------------------------------------
-- The client sends a request: {"id", "status"}, or {"stopped": true} when it's
-- clearly not allowed. p_ask: it was stopped, and they ask our team.
create function public.send_request(p_request jsonb, p_ask boolean default false)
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

-- Our team's answer: on one waiting for us, or one a shopper told us about.
-- p_seen: when it was last changed, as our team saw it.
create function public.decide_request(p_request uuid, p_ok boolean, p_seen timestamptz default null)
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
    if p_ok then
      return; -- nothing changed for the client
    end if;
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

-- A shopper says it isn't allowed. It leaves their list, and our team looks.
create function public.flag_request(p_request uuid, p_note text default null)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  r public.requests;
begin
  select * into r from public.requests where id = p_request;
  if not found or v_me is null or r.client_id = v_me or not public.is_vetted_shopper()
    or (r.shopper_id is not null and r.shopper_id <> v_me) then
    raise exception 'Not allowed';
  end if;
  if r.status not in ('open', 'quoted') then
    raise exception 'This request is already closed.';
  end if;
  insert into public.request_flags (request_id, shopper_id, note)
  values (r.id, v_me, nullif(left(btrim(coalesce(p_note, '')), 300), ''))
  on conflict (request_id, shopper_id) do nothing;
  if not found then
    return; -- already told us
  end if;
  if r.shopper_id is null and not exists (select 1 from public.quotes q where q.request_id = r.id and q.shopper_id = v_me) then
    insert into public.cleared_requests (shopper_id, request_id) values (v_me, r.id) on conflict do nothing;
  end if;
  perform public.push_team('A shopper flagged a request', left(r.title, 80), '/admin/reviews', 'check-' || r.id);
end;
$$;

revoke execute on function public.tidy_word(), public.plain_words(text), public.word_pattern(text), public.check_words(text, text, text, text[], text, text, text),
  public.push_team(text, text, text, text), public.check_new_request(), public.check_changed_request(), public.note_review(),
  public.send_request(jsonb, boolean), public.decide_request(uuid, boolean, timestamptz), public.flag_request(uuid, text) from public, anon, authenticated;
grant execute on function public.plain_words(text), public.send_request(jsonb, boolean), public.decide_request(uuid, boolean, timestamptz),
  public.flag_request(uuid, text) to authenticated;
