-- The charge email tells clients outside Canada that they pay in Canadian
-- dollars. `abroad`: the order goes to another country.
create or replace function public.email_charged()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_abroad boolean;
begin
  select r.ship_to ~ ', [A-Z]{2}$' and r.ship_to !~ ', CA$' into v_abroad
  from public.deals d join public.requests r on r.id = d.request_id where d.id = new.deal_id;
  perform public.queue_deal_email(new.deal_id, 'client', 'charged', new.id::text,
    jsonb_build_object('total', new.total::text, 'luxury', new.luxury, 'test', coalesce(new.test, true), 'abroad', coalesce(v_abroad, false)));
  return new;
exception when others then
  raise warning 'charge email not written: %', sqlerrm; -- never in the way of a payment
  return new;
end;
$$;
