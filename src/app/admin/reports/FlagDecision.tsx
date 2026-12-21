"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DEMO_NOTE, useDemo } from "../demo";

const small = "h-8 flex-1 text-[12px] font-semibold disabled:opacity-60";

// An open flag: give the shopper a strike, or dismiss it.
// An open appeal: remove the strike, or keep it.
export function FlagDecision({ id, appeal, canStrike }: { id: string; appeal: boolean; canStrike: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const demo = useDemo();

  async function run(yes: boolean) {
    if (demo) return setError(DEMO_NOTE);
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error } = appeal
      ? await supabase.rpc("decide_appeal", { p_flag: id, p_remove: yes })
      : await supabase.rpc("decide_flag", { p_flag: id, p_strike: yes });
    setBusy(false);
    if (error) return setError(error.message);
    router.refresh();
  }

  return (
    <div className="mt-2.5">
      <div className="flex gap-2">
        {(appeal || canStrike) && (
          <button type="button" disabled={busy} onClick={() => run(true)} className={`${small} bg-card-accent text-card-accent-text`}>
            {appeal ? "Remove strike" : "Give strike"}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => run(false)} className={`${small} border border-card-accent text-card-heading`}>
          {appeal ? "Keep strike" : "Dismiss"}
        </button>
      </div>
      {error && (
        <p role="alert" className="pt-1.5 text-[12px] text-card-down">
          {error}
        </p>
      )}
    </div>
  );
}
