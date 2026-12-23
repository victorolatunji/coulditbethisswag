-- Shopper usernames and "Shopping since" (HEIS, 23 Dec 2026).
--
-- 1. Shoppers choose their own username. When an admin turns someone into a
--    shopper, they get a temporary one and pick their own the first time
--    they open the shopper side. Shoppers who already exist keep theirs.
-- 2. "Shopping since" is the year they became a shopper, set by itself.
--    Nobody types it.

alter table public.shoppers add column handle_chosen boolean not null default false;
update public.shoppers set handle_chosen = true;

-- the year they became a shopper, for everyone
update public.shoppers set shopping_since = extract(year from created_at)::smallint;

create function public.shopper_defaults()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.shopping_since := extract(year from now())::smallint;
  return new;
end;
$$;
create trigger shoppers_defaults before insert on public.shoppers
  for each row execute function public.shopper_defaults();

-- shoppers can't change these themselves
create function public.guard_shopper_identity()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  if public.is_trusted() then
    return new;
  end if;
  if new.shopping_since is distinct from old.shopping_since
    or new.handle_chosen is distinct from old.handle_chosen then
    raise exception 'Only an admin can change that';
  end if;
  return new;
end;
$$;
create trigger shoppers_identity_guard before update on public.shoppers
  for each row execute function public.guard_shopper_identity();

-- is this username free? (checked as they type)
create function public.handle_available(p_handle text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select lower(p_handle) ~ '^[a-z0-9_]{3,30}$'
    and not exists (select 1 from public.shoppers where handle = lower(p_handle) and id <> auth.uid());
$$;

-- pick my username, once
create function public.choose_handle(p_handle text)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_handle text := lower(trim(p_handle));
begin
  if v_handle !~ '^[a-z0-9_]{3,30}$' then
    raise exception 'Use 3 to 30 letters, numbers or _.';
  end if;
  if not exists (select 1 from public.shoppers where id = auth.uid() and not handle_chosen) then
    raise exception 'Your username is already set.';
  end if;
  begin
    update public.shoppers set handle = v_handle, handle_chosen = true where id = auth.uid();
  exception when unique_violation then
    raise exception 'That username is taken.';
  end;
end;
$$;

revoke execute on function public.handle_available(text), public.choose_handle(text) from public, anon;
grant execute on function public.handle_available(text), public.choose_handle(text) to authenticated;
