"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";

const small = "h-7 flex-1 text-[11px] font-semibold disabled:opacity-60";

// An open flag: give the person who wrote it a strike, or dismiss it.
export function FlagDecision({ id, canStrike }: { id: string; canStrike: boolean }) {
  const router = useRouter();
  const [fraud, setFraud] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function run(strike: boolean) {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("decide_flag", { p_flag: id, p_strike: strike, p_fraud: strike && fraud });
    setBusy(false);
    if (error) return setError(error.message);
    refreshBadges();
    router.refresh();
  }

  return (
    <div className="mt-2.5">
      {canStrike && <FraudBox on={fraud} set={setFraud} />}
      <div className="flex gap-2">
        {canStrike && (
          <button type="button" disabled={busy} onClick={() => run(true)} className={`${small} bg-card-accent text-card-accent-text`}>
            {fraud ? "Strike and suspend" : "Give strike"}
          </button>
        )}
        <button type="button" disabled={busy} onClick={() => run(false)} className={`${small} border border-card-accent text-card-heading`}>
          Dismiss
        </button>
      </div>
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </div>
  );
}

export function FraudBox({ on, set }: { on: boolean; set: (v: boolean) => void }) {
  return (
    <label className="flex cursor-pointer items-center gap-2 pb-2 text-[11px]">
      <input type="checkbox" checked={on} onChange={(e) => set(e.target.checked)} className="size-3.5 flex-none accent-[#0A1F5C]" />
      Clear fraud: suspend now
    </label>
  );
}
