-- Live updates for new quotes. The app listens for new messages and new
-- quotes together (src/lib/badges.ts), but only messages were switched on
-- for live updates, and that made the whole listener fail, messages too.
-- People still only receive rows they're allowed to read.

do $$
begin
  if not exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'quotes'
  ) then
    alter publication supabase_realtime add table public.quotes;
  end if;
end $$;
