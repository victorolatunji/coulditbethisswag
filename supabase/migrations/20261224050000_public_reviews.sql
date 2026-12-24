-- Ratings and feedback on shopper profiles (HEIS, 24 Dec 2026).
-- The latest ones show on a shopper's public profile, so feedback can't carry
-- contact details: emails, links, @handles and phone numbers are hidden, the
-- same way as in deal chats. Reviewers show by first name only.

-- feedback with contact details swapped for •••
create function public.clean_note(p_note text)
returns text
language sql
immutable
set search_path = ''
as $$
  select nullif(btrim(
    regexp_replace(
      regexp_replace(
        regexp_replace(
          regexp_replace(
            regexp_replace(coalesce(p_note, ''), '[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}', '•••', 'g'),
            '(https?://|www\.)\S+', '•••', 'gi'),
          '\m[A-Za-z0-9-]+\.(com|net|org|co|io|me|ly|app|link|shop|store|uk)\M\S*', '•••', 'gi'),
        '(^|\s)@[A-Za-z0-9._]{2,}', '\1•••', 'g'),
      '\+?\(?\d[\d\s().-]{6,}\d', '•••', 'g')
  ), '');
$$;
revoke execute on function public.clean_note(text) from public, anon;

-- new feedback is cleaned as it's saved
create function public.clean_rating_note()
returns trigger
language plpgsql
security definer -- runs clean_note, which clients can't call directly
set search_path = ''
as $$
begin
  new.note := public.clean_note(new.note);
  return new;
end;
$$;

drop trigger if exists ratings_clean_note on public.ratings;
create trigger ratings_clean_note
  before insert on public.ratings
  for each row execute function public.clean_rating_note();

-- A shopper's ratings, newest first: stars, feedback (cleaned, older ones
-- too), when, and the reviewer's first name. `mine`: the one you gave.
-- The deal id is only for admins, who can remove a rating.
create function public.shopper_reviews(p_shopper uuid, p_limit integer default 3)
returns table (deal_id uuid, stars smallint, note text, rated_at timestamptz, reviewer text, mine boolean, total integer)
language sql
stable
security definer
set search_path = ''
as $$
  select
    case when public.is_admin() then r.deal_id end,
    r.stars,
    public.clean_note(r.note),
    r.created_at,
    coalesce(nullif(split_part(btrim(p.display_name), ' ', 1), ''), 'A client'),
    r.client_id = auth.uid(),
    (count(*) over ())::integer
  from public.ratings r
  left join public.profiles p on p.id = r.client_id
  where r.shopper_id = p_shopper
  order by r.created_at desc
  limit least(greatest(coalesce(p_limit, 3), 1), 50);
$$;
revoke execute on function public.shopper_reviews(uuid, integer) from public;
grant execute on function public.shopper_reviews(uuid, integer) to anon, authenticated;
