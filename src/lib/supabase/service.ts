import "server-only";
import { createClient } from "@supabase/supabase-js";

// Supabase as our own server, with the secret key. Only for what nobody
// else may say, like "this payment went through". Never for showing pages.
export function createServiceClient() {
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!key) throw new Error("SUPABASE_SERVICE_ROLE_KEY is missing");
  return createClient(process.env.NEXT_PUBLIC_SUPABASE_URL!, key, {
    auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  });
}
