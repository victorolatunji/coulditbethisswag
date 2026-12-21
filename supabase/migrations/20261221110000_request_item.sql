-- A request started from a piece in the app (Home, Heat, a world) keeps
-- which piece it was, so its picture shows on the request and the order.
-- Empty when the client asked for something not in the app.
alter table public.requests
  add column product_id text check (char_length(product_id) <= 40);
