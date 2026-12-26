-- A shopper's own town with a province or state as its country ("Toronto, ON"):
-- the real country, like bug_check_fixes did for clients. It decides the
-- international fee and how Stripe pays them.
do $$
declare
  v_ca text := '^([^,]+), (ON|QC|BC|AB|MB|NB|NS)$';
  v_us text := '^([^,]+), (NY|NJ|NV|NH|TX|WA|OH|MI|OR|UT|WI|CT|DC|IA|KS|ND|NM|OK|RI|WV|WY|HI|AK)$';
begin
  update public.shoppers set city = regexp_replace(city, v_ca, '\1, CA') where city ~ v_ca;
  update public.shoppers set city = regexp_replace(city, v_us, '\1, US') where city ~ v_us;
end;
$$;
