"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";

const small = "h-7 text-[11px] font-semibold disabled:opacity-60";

// An appeal: remove the strike, or keep it.
export function AppealDecision({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function run(remove: boolean) {
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("decide_strike", { p_strike: id, p_remove: remove });
    setBusy(false);
    if (error) return setError(error.message);
    refreshBadges();
    router.refresh();
  }
  return (
    <>
      <div className="mt-2.5 flex gap-2">
        <button type="button" disabled={busy} onClick={() => run(true)} className={`${small} flex-1 bg-card-accent text-card-accent-text`}>
          Remove strike
        </button>
        <button type="button" disabled={busy} onClick={() => run(false)} className={`${small} flex-1 border border-card-accent text-card-heading`}>
          Keep strike
        </button>
      </div>
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </>
  );
}

// Take a strike off without an appeal.
export function RemoveStrike({ id, who }: { id: string; who: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function remove() {
    if (!confirm(`Remove this strike? We tell ${who}.`)) return;
    setBusy(true);
    const { error } = await createClient().rpc("take_off_strike", { p_strike: id });
    setBusy(false);
    if (error) alert(error.message); // gone already: show how it is now
    refreshBadges();
    router.refresh();
  }
  return (
    <button type="button" disabled={busy} onClick={remove} className={`${small} flex-none border border-card-accent px-3 text-card-heading`}>
      Remove strike
    </button>
  );
}

// Let a suspended person back in. Their strikes stay.
export function LiftSuspension({ userId, side, who }: { userId: string; side: "client" | "shopper"; who: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function lift() {
    if (!confirm(`Let ${who} back in?${side === "shopper" ? " Their deals on hold carry on." : ""} Their strikes stay, but never more than 2, so one more suspends them again.`)) return;
    setBusy(true);
    const { error } = await createClient().rpc("lift_suspension", { p_user: userId, p_side: side });
    setBusy(false);
    if (error) return alert(error.message);
    router.refresh();
  }
  return (
    <button type="button" disabled={busy} onClick={lift} className={`${small} flex-none border border-card-accent px-3 text-card-heading`}>
      Lift
    </button>
  );
}
