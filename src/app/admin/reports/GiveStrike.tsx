"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { FraudBox } from "./FlagDecision";

const small = "h-7 px-3 text-[11px] font-semibold disabled:opacity-60";

// Give someone a strike, with the reason they'll see. `on`: in a list of
// people, or side by side on a case.
export function GiveStrike({ userId, side, who, dealId, on = "card" }: { userId: string; side: "client" | "shopper"; who: string; dealId?: string; on?: "card" | "case" }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState("");
  const [fraud, setFraud] = useState(false);
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState("");

  async function give() {
    if (reason.trim().length < 5) return setError("Say why. They see this.");
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("give_strike", { p_user: userId, p_side: side, p_reason: reason, p_deal: dealId ?? null, p_fraud: fraud });
    setBusy(false);
    if (error) return setError(error.message);
    setOpen(false);
    setReason("");
    setFraud(false);
    setDone(true);
    router.refresh();
  }

  if (!open) {
    return (
      <div className={on === "case" ? "" : "flex items-center gap-2"}>
        <button type="button" onClick={() => setOpen(true)} className={`${on === "case" ? "h-8 w-full px-2 text-[11px] font-semibold" : small} border border-card-accent text-card-heading`}>
          {on === "case" ? `Strike the ${side}` : "Give strike"}
        </button>
        {done && (
          <span role="status" className={`text-[11px] text-card-muted ${on === "case" ? "block pt-1" : ""}`}>
            Strike given.
          </span>
        )}
      </div>
    );
  }
  return (
    <div className={`w-full ${on === "case" ? "col-span-2" : ""}`}>
      <p className="pb-1.5 text-[11px] font-semibold text-card-heading">
        Strike for {who} ({side})
      </p>
      <input
        value={reason}
        onChange={(e) => setReason(e.target.value)}
        maxLength={300}
        aria-label="Why"
        placeholder="Why? They see this and can appeal."
        className="mb-2 h-8 w-full border border-card-muted/30 bg-transparent px-2.5 text-[12px] text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]"
      />
      <FraudBox on={fraud} set={setFraud} />
      {error && (
        <p role="alert" className="pb-2 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <div className="flex gap-2">
        <button type="button" disabled={busy} onClick={give} className={`${small} bg-card-accent text-card-accent-text`}>
          {busy ? "One moment…" : fraud ? "Strike and suspend" : "Give strike"}
        </button>
        <button type="button" disabled={busy} onClick={() => setOpen(false)} className={`${small} border border-card-accent text-card-heading`}>
          Cancel
        </button>
      </div>
    </div>
  );
}
