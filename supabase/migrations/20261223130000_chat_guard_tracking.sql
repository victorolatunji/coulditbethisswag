-- Chat guard: let dates and tracking numbers through (HEIS, 23 Dec 2026).
-- Any 8 to 15 digits used to count as a phone number, so "Tracking
-- 123456789012" or "2026-12-23" was hidden and the sender flagged.
-- Phone numbers are still hidden, and so are emails, links and @handles.

-- Does this run of digits look like a courier's tracking number?
--   p_said: the message says so just before it ("tracking: ...")
create function public.is_tracking_number(p_number text, p_said boolean)
returns boolean
language plpgsql
immutable
set search_path = ''
as $$
declare
  d text := regexp_replace(p_number, '\D', '', 'g');
  n integer := char_length(d);
  v_sum integer := 0;
  v_fedex boolean := false;
  v_dhl boolean := false;
  v_phone boolean;
begin
  -- written like a phone number: +44..., 0044..., (416)...
  if p_number ~ '^\+' or p_number ~ '\(\d{1,4}\)' or d ~ '^00' then
    return false;
  end if;
  -- FedEx (12 digits) and DHL (10) end in a check digit
  if n = 12 then
    for i in 1..11 loop
      v_sum := v_sum + substr(d, i, 1)::integer * (array[3, 1, 7])[(i - 1) % 3 + 1];
    end loop;
    v_fedex := (v_sum % 11) % 10 = substr(d, 12, 1)::integer;
  elsif n = 10 then
    v_dhl := left(d, 9)::bigint % 7 = substr(d, 10, 1)::integer;
  end if;

  -- shaped like a phone number: North America, a local number starting with
  -- 0, or common mobile numbers with a country code
  v_phone := d ~ '^(1?[2-9]\d\d[2-9]\d{6}|0\d{8,10}|447\d{9}|234[789]\d{9}|233[25]\d{8}|33[67]\d{8}|491[567]\d{8,9}|393\d{8,9}|346\d{8}|9715\d{8}|91[6-9]\d{9}|861\d{10}|81[789]0\d{8})$';

  if p_said then
    return v_dhl or not v_phone;
  end if;
  -- on its own: only what is hardly ever a phone number
  return n >= 14 or (v_fedex and not v_phone);
end;
$$;
revoke execute on function public.is_tracking_number(text, boolean) from public, anon, authenticated;

-- the same guard as before, with a more careful phone number step
create or replace function public.guard_message()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_body text := new.body;
  v_reasons text[] := '{}';
  -- parts already looked at are swapped for one-letter stand-ins, then put back
  v_parts text[] := '{}';
  v_base constant integer := 57344;
  v_part text;
  v_before text;
  v_gap text;
  v_said boolean;
  v_last text := null; -- stand-in of the last tracking number ("... and ...")
  v_safe text;
  m text;
  p integer;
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

  -- set aside dates, and tracking numbers with letters in them
  -- (UPS 1Z..., post RR123456789CA, Amazon TBA...)
  foreach v_safe in array array[
    '\m(?:19|20)\d\d([-/. ]?)(?:0?[1-9]|1[0-2])\2(?:0?[1-9]|[12]\d|3[01])\M(?![-.]\d)',
    '\m(?:0?[1-9]|[12]\d|3[01])([-/.])(?:0?[1-9]|[12]\d|3[01])\2(?:19|20)\d\d\M(?![-.]\d)',
    '\m1Z(?:\s?[0-9A-Z]){16}\M',
    '\m[A-Z]{2}\s?\d{9}\s?[A-Z]{2}\M',
    '\mTBA\d{12}\M'
  ] loop
    loop
      m := substring(v_body from '(?i)(' || v_safe || ')');
      exit when m is null;
      v_parts := array_append(v_parts, m);
      p := position(m in v_body);
      v_body := overlay(v_body placing chr(v_base + array_length(v_parts, 1)) from p for char_length(m));
    end loop;
  end loop;

  -- phone numbers: 8 to 15 digits, with or without spaces, dots or dashes,
  -- unless it's a tracking number
  loop
    m := substring(v_body from '(\+?\(?\d[\d\s().-]{6,}\d)');
    exit when m is null;
    p := position(m in v_body);
    v_before := left(v_body, p - 1);
    digits := char_length(regexp_replace(m, '\D', '', 'g'));
    v_part := m;
    if digits between 8 and 15 then
      -- what's between the last "tracking" (or courier) and the number
      v_gap := substring(v_before from '(?i).*\m(?:track|tracking|waybill|awb|parcel|package|shipment|fedex|dhl|ups|usps|purolator|canada post|royal mail|dpd|evri|aramex|gls)\M(\D{0,30})$');
      v_said := v_gap is not null and v_gap !~* '\m(call|text|phone|cell|mobile|whatsapp|ring|reach|contact)\M';
      -- a second one right after: "tracking 123... and 456..."
      if not v_said and v_last is not null then
        v_said := v_before ~* (v_last || '(\s|,|&|/|and|or)*$');
      end if;
      if public.is_tracking_number(m, v_said) then
        if v_said then
          v_last := chr(v_base + coalesce(array_length(v_parts, 1), 0) + 1);
        end if;
      else
        v_part := '•••';
        if not 'phone' = any(v_reasons) then
          v_reasons := array_append(v_reasons, 'phone');
        end if;
      end if;
    end if;
    v_parts := array_append(v_parts, v_part);
    v_body := overlay(v_body placing chr(v_base + array_length(v_parts, 1)) from p for char_length(m));
  end loop;

  -- put everything back
  for i in 1..coalesce(array_length(v_parts, 1), 0) loop
    v_body := replace(v_body, chr(v_base + i), v_parts[i]);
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
