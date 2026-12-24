import "server-only";
import { createClient } from "@supabase/supabase-js";

// Supabase as a signed-out visitor, for things everyone sees the same way
// (published items, the Heat Chart, shopper cards). It never knows who is
// asking, so what it reads can be remembered and shared for a moment.
// Never use it for anything personal: that goes through ./server.
export function createPublicClient() {
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}

// How long public things are remembered, in seconds. The server keeps them
// 30 at most, and a phone may hold a page 30 more, so an edit always shows
// within a minute.
export const PUBLIC_LIFE = { stale: 30, revalidate: 15, expire: 30 };
