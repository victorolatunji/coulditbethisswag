-- Strikes, pauses and the like were readable by anyone through the API, though
-- no page showed them. Now only the card clients see can be read directly; the
-- rest comes from my_shopper_card and admin_shoppers.
-- Run this only once the app that uses those two is live.
revoke select on public.shoppers from anon, authenticated;
grant select (id, handle, name, city, bio, worlds, photo_url, reply_time, shopping_since, vetted, rating_avg,
  rating_count, finds, portfolio, suspended, handle_chosen, created_at, updated_at)
  on public.shoppers to anon, authenticated;
