import { createServerClient } from "@supabase/ssr";
import { cookies } from "next/headers";
import { connection } from "next/server";

// Supabase client for server components, server actions and route handlers.
export async function createClient() {
  // wait for the real visit before talking to Supabase: it checks the
  // clock (Date.now) to see if a sign-in has expired, which Next won't
  // allow while it pre-builds pages ahead of time
  await connection();
  const cookieStore = await cookies();

  return createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return cookieStore.getAll();
        },
        setAll(cookiesToSet) {
          try {
            cookiesToSet.forEach(({ name, value, options }) => cookieStore.set(name, value, options));
          } catch {
            // Called from a server component: safe to ignore when a proxy refreshes sessions.
          }
        },
      },
    },
  );
}
