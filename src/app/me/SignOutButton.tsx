"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { closeConnect } from "@/lib/connect";
import { createClient } from "@/lib/supabase/client";
import { useOnLeave } from "@/lib/use-on-leave";

// Signs you out on this device only (your other devices, and their alerts,
// carry on), then takes you to the sign-in page.
export function SignOutButton({ next = "/login" }: { next?: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  useOnLeave(() => setBusy(false));

  return (
    <button
      type="button"
      disabled={busy}
      onClick={async () => {
        setBusy(true);
        closeConnect();
        await createClient().auth.signOut({ scope: "local" });
        router.replace(next);
        router.refresh();
      }}
      className="h-9 w-full border border-line text-[11px] font-medium text-heading disabled:opacity-60"
    >
      {busy ? "Signing out…" : "Sign out"}
    </button>
  );
}
