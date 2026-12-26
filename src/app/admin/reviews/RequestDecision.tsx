"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";

// Let a request through, or say we can't source it. `live`: shoppers can see
// it already, so it's keep it or take it down.
export function RequestDecision({ id, seen, live, hasDeal }: { id: string; seen: string; live: boolean; hasDeal: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function decide(ok: boolean) {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("decide_request", { p_request: id, p_ok: ok, p_seen: live ? null : seen });
    setBusy(false);
    if (error) {
      setError(error.message);
      return router.refresh(); // changed or decided meanwhile: show how it is now
    }
    refreshBadges();
    router.refresh();
  }

  return (
    <>
      {error && (
        <p role="alert" className="pt-2 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <div className="mt-2.5 flex gap-2">
        <button type="button" disabled={busy} onClick={() => decide(true)} className="h-7 flex-1 bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
          {live ? "It's fine" : "Send to shoppers"}
        </button>
        {!hasDeal && (
          <button type="button" disabled={busy} onClick={() => decide(false)} className="h-7 flex-1 border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60">
            {live ? "Take it down" : "We can't source it"}
          </button>
        )}
      </div>
    </>
  );
}
