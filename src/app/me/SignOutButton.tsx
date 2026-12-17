"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Signs you out on this device, then takes you to the sign-in page.
export function SignOutButton({ next = "/login" }: { next?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        await createClient().auth.signOut();
        router.replace(next);
        router.refresh();
      }}
      className="h-11 w-full border border-line text-[13px] font-medium text-heading disabled:opacity-60"
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
