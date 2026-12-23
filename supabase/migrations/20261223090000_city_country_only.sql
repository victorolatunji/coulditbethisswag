-- Locations are city and country only ("Toronto, CA"). Older saves kept a
-- province or state in the middle ("Toronto, Ontario, CA"): keep the first
-- and last parts.
update public.profiles
set city = trim(split_part(city, ',', 1)) || ', ' || trim(regexp_replace(city, '^.*,', ''))
where city like '%,%,%';

update public.shoppers
set city = trim(split_part(city, ',', 1)) || ', ' || trim(regexp_replace(city, '^.*,', ''))
where city like '%,%,%';

update public.requests
set ship_to = trim(split_part(ship_to, ',', 1)) || ', ' || trim(regexp_replace(ship_to, '^.*,', ''))
where ship_to like '%,%,%';
