-- Heat page: items an admin picked by hand (HEIS, 22 Dec 2026). They show
-- without ranks until the weekly chart counts real activity.
alter table public.items add column on_heat boolean not null default false;
