-- Canadian dollars to start with, for new accounts and requests. Accounts that
-- exist already keep the currency they have.
alter table public.profiles alter column currency set default 'CAD';
alter table public.requests alter column currency set default 'CAD';
