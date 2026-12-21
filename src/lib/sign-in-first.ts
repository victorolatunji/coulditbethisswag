"use client";

import { useRouter } from "next/navigation";
import { createClient } from "@/lib/supabase/client";

// For buttons that need an account: signed in → true, go ahead.
// Signed out → off to sign in, then straight back to `next` to carry on.
export function useSignInFirst() {
  const router = useRouter();
  return async (next: string) => {
    const { data } = await createClient().auth.getSession();
    if (data.session) return true;
    router.push(`/login?next=${encodeURIComponent(next)}`);
    return false;
  };
}
