"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import type { HeldDeal } from "@/lib/admin";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";

const small = "h-7 flex-1 text-[11px] font-semibold disabled:opacity-60";

// A deal on hold because the shopper is suspended: end it with a refund, or
// let it go on. (It carries on by itself if they're let back in.)
export function HeldDecision({ deal }: { deal: HeldDeal }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const done = deal.status === "completed";
  const lost = [
    deal.shipped && (done ? "The client keeps the piece." : "The piece is already on its way."),
    deal.weSpent && `The ${deal.weSpent} we spent isn't coming back.`,
  ].filter(Boolean);

  async function run(finish: boolean) {
    const ask = finish
      ? done
        ? "Take the hold off? The shopper gets paid."
        : "Let this deal carry on? The shopper gets paid as usual."
      : ["Cancel and refund the client in full?", ...lost].join(" ");
    if (!confirm(ask)) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("decide_frozen", { p_deal: deal.id, p_finish: finish });
    setBusy(false);
    if (error) return setError(error.message);
    // the refund goes out now, not with the next hourly run
    tidyMoney();
    refreshBadges();
    router.refresh();
  }

  const coming = deal.shipped && !done; // the client may not have it yet
  if (deal.reported) return <p className="mt-2.5 text-[11px] font-semibold">The client reported a problem. Decide that first.</p>;
  return (
    <>
      {coming && <p className="pt-1.5 text-[11px]">You can pay the shopper once the client has the piece.</p>}
      {lost.length > 0 && <p className="pt-1.5 text-[11px] text-card-muted">If you refund: {lost.join(" ")}</p>}
      <div className="mt-2.5 flex gap-2">
        <button type="button" disabled={busy} onClick={() => run(false)} className={`${small} ${deal.shipped ? "border border-card-accent text-card-heading" : "bg-card-accent text-card-accent-text"}`}>
          Cancel and refund
        </button>
        {!coming && (
          <button type="button" disabled={busy} onClick={() => run(true)} className={`${small} border border-card-accent text-card-heading`}>
            {done ? "Pay the shopper" : "Let it finish"}
          </button>
        )}
      </div>
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
    </>
  );
}
