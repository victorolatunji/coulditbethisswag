-- Share your wishlist (HEIS, 24 Dec 2026).
-- Tapping Share in Profile makes one long random link. Anyone with it sees
-- your first name and the pieces on your list, nothing else. Stop sharing
-- removes it for good; sharing again makes a new one. The wishlist table
-- itself stays private: visitors only get in through shared_wishlist.

create table public.wishlist_shares (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  token uuid not null unique default gen_random_uuid(),
  created_at timestamptz not null default now()
);

alter table public.wishlist_shares enable row level security;
create policy "wishlist shares: see own" on public.wishlist_shares
  for select to authenticated
  using (user_id = (select auth.uid()));
create policy "wishlist shares: stop own" on public.wishlist_shares
  for delete to authenticated
  using (user_id = (select auth.uid()));

revoke all on public.wishlist_shares from public, anon, authenticated;
grant select, delete on public.wishlist_shares to authenticated;

-- your link's secret part, made the first time you share
create function public.share_wishlist()
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_me uuid := auth.uid();
  v_token uuid;
begin
  if v_me is null then
    raise exception 'Sign in first';
  end if;
  insert into public.wishlist_shares (user_id) values (v_me) on conflict (user_id) do nothing;
  select s.token into v_token from public.wishlist_shares s where s.user_id = v_me;
  return v_token;
end;
$$;
revoke execute on function public.share_wishlist() from public, anon;
grant execute on function public.share_wishlist() to authenticated;

-- What a link shows: the owner's first name and the published pieces, newest
-- first. No row: there's no such link. The name is left out when it's the
-- start of their email (what new accounts get until they type a name) or
-- looks like an address or a number.
create function public.shared_wishlist(p_token uuid)
returns table (first_name text, item_ids text[])
language sql
stable
security definer
set search_path = ''
as $$
  select
    case
      when btrim(p.display_name) = split_part(u.email, '@', 1) then null
      when n.first ~ '[0-9@._+/:]' then null
      else nullif(left(n.first, 30), '')
    end,
    array(
      select w.item_id
      from public.wishlist w
      join public.items i on i.id::text = w.item_id and i.state = 'published'
      where w.user_id = s.user_id
      order by w.created_at desc, w.item_id
      limit 200
    )
  from public.wishlist_shares s
  join public.profiles p on p.id = s.user_id
  join auth.users u on u.id = s.user_id
  cross join lateral (select split_part(btrim(coalesce(p.display_name, '')), ' ', 1) as first) n
  where s.token = p_token;
$$;
revoke execute on function public.shared_wishlist(uuid) from public;
grant execute on function public.shared_wishlist(uuid) to anon, authenticated;
