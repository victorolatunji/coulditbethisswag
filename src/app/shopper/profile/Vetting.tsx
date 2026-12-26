"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Apply to be vetted, once every box on the checklist is ticked
export function ApplyButton({ ready }: { ready: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function apply() {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("apply_for_vetting");
    setBusy(false);
    if (error) return setError(error.message);
    router.refresh();
  }
  return (
    <>
      <button
        type="button"
        onClick={apply}
        disabled={!ready || busy}
        className="mt-3 h-9 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-40"
      >
        {busy ? "One moment…" : "Apply to be vetted"}
      </button>
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </>
  );
}
