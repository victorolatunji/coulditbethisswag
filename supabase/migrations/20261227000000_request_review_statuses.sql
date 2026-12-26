-- Two more steps for a request: waiting for our team to look at it, and not
-- approved. On their own, because the database can't use a new value in the
-- same step it's added. Shoppers only ever see 'open' and 'quoted'.
alter type public.request_status add value if not exists 'review';
alter type public.request_status add value if not exists 'declined';
