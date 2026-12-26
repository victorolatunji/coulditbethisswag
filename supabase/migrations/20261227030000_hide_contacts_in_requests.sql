-- Contact details are hidden in requests and quotes too, like in chats and
-- ratings. Links to a listing keep working: only links to reach someone go.

-- a link to a person or a chat (a post or a listing on the same site is fine)
create function public.is_contact_link(p_link text)
returns boolean
language sql
immutable
set search_path = ''
as $$
  select p_link ~* '^(mailto|tel|sms|whatsapp|tg):'
    or p_link ~* '^(https?://)?([a-z0-9-]+\.)*(wa\.me|whatsapp\.com|t\.me|telegram\.me|telegram\.org|m\.me|messenger\.com|signal\.me|signal\.group|line\.me|discord\.gg|snapchat\.com|linktr\.ee|paypal\.me|cash\.app|venmo\.com|revolut\.me)([/?#:]|$)'
    or p_link ~* '^(https?://)?([a-z0-9-]+\.)*discord\.com/(invite|users)/'
    or (p_link ~* '^(https?://)?([a-z0-9-]+\.)*instagram\.com([/?#]|$)' and p_link !~* 'instagram\.com/([^/]+/)?(p|reel|reels|tv)/')
    or (p_link ~* '^(https?://)?([a-z0-9-]+\.)*(facebook|fb)\.com([/?#]|$)' and p_link !~* '(facebook|fb)\.com/(marketplace|share|photo|groups/[^/]+/(posts|permalink))');
$$;

-- a phone number, not a style code (555088-134), sizes, years, dates or prices
create function public.looks_like_phone(p_text text)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_digits text := regexp_replace(p_text, '\D', '', 'g');
  v_groups text[] := array_remove(regexp_split_to_array(btrim(p_text), '\D+'), '');
  v_longest integer;
  v_shortest integer;
begin
  if char_length(v_digits) not between 8 and 15 then
    return false;
  end if;
  if p_text ~ '^\s*\+' then
    return true;
  end if;
  if char_length(v_digits) < 10 then
    return v_digits ~ '^0' and p_text !~ '^\d{1,2}[.-]\d{1,2}[.-]\d{4}$';
  end if;
  if v_digits ~ '^0' then
    return p_text !~ '^\d{1,2}[.-]\d{1,2}[.-]\d{4}';
  end if;
  select max(char_length(g)), min(char_length(g)) into v_longest, v_shortest from unnest(v_groups) g;
  return v_longest >= 4 and not (cardinality(v_groups) > 1 and v_shortest = 4 and v_longest = 4)
    and p_text !~ '^\d{4}-\d{2}-\d{2}';
end;
$$;

create function public.hide_contacts(p_text text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v_out text := '';
  w text;
  v_rest text := '';
  m text;
begin
  if p_text is null then
    return null;
  end if;
  -- word by word, spaces kept: links are kept or hidden whole, so the
  -- numbers inside a listing link are never taken for a phone number
  for w in select (regexp_matches(p_text, '\s+|\S+', 'g'))[1] loop
    if public.is_contact_link(ltrim(w, '([<"''')) then
      v_rest := v_rest || '•••';
    elsif w ~* '^[(\[<"'']*(https?://|www\.)' then
      v_out := v_out || public.hide_plain_contacts(v_rest) || w;
      v_rest := '';
    else
      v_rest := v_rest || w;
    end if;
  end loop;
  return v_out || public.hide_plain_contacts(v_rest);
end;
$$;

-- emails, @names and phone numbers in plain words
create function public.hide_plain_contacts(p_text text)
returns text
language plpgsql
immutable
set search_path = ''
as $$
declare
  v text := p_text;
  m text;
begin
  v := regexp_replace(v, '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '•••', 'g');
  v := regexp_replace(v, '(^|\s)@[A-Za-z0-9._]{2,}', '\1•••', 'g');
  for m in select (regexp_matches(v, '\+?\(?\d[\d\s().-]{6,}\d', 'g'))[1] loop
    if public.looks_like_phone(m) then
      v := replace(v, m, '•••');
    end if;
  end loop;
  return v;
end;
$$;

-- "contacts" sorts before "words": hidden first, then checked
create function public.hide_request_contacts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.title := left(public.hide_contacts(new.title), 200);
  new.brand := left(public.hide_contacts(new.brand), 80);
  new.size := left(public.hide_contacts(new.size), 40);
  new.notes := public.hide_contacts(new.notes);
  if new.links is not null then
    new.links := array(select l from unnest(new.links) with ordinality as x(l, n) where not public.is_contact_link(btrim(l)) and l !~ '^\s*[^/\s]+@[^/\s]+$' order by n);
  end if;
  return new;
end;
$$;
create trigger requests_contacts before insert on public.requests
  for each row execute function public.hide_request_contacts();
-- only when they really changed: an open request's words stay as they are
create trigger requests_contacts_changed before update of title, brand, size, notes, links on public.requests
  for each row when (new.title is distinct from old.title or new.brand is distinct from old.brand or new.size is distinct from old.size
    or new.notes is distinct from old.notes or new.links is distinct from old.links)
  execute function public.hide_request_contacts();

create function public.hide_quote_contacts()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  new.note := public.hide_contacts(new.note);
  return new;
end;
$$;
create trigger quotes_contacts before insert or update of note on public.quotes
  for each row execute function public.hide_quote_contacts();

-- the ones still open today
update public.quotes set note = note where status = 'pending' and note is not null and note is distinct from public.hide_contacts(note);

revoke execute on function public.is_contact_link(text), public.looks_like_phone(text), public.hide_contacts(text), public.hide_plain_contacts(text),
  public.hide_request_contacts(), public.hide_quote_contacts() from public, anon, authenticated;
