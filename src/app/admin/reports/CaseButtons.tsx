"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";

const look = "h-8 flex-none border border-card-accent px-3 text-[11px] font-semibold text-card-heading disabled:opacity-60";

export function ReopenCase({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!confirm("Reopen this case? The deal goes on hold and we tell both sides.")) return;
    setBusy(true);
    const { error } = await createClient().rpc("reopen_case", { p_report: id });
    setBusy(false);
    if (error) alert(error.message); // changed already: show how it is now
    refreshBadges();
    router.refresh();
  }
  return (
    <button type="button" disabled={busy} onClick={go} className={look}>
      Reopen
    </button>
  );
}

// a shopper paid us back outside Stripe
export function DebtPaid({ id, who, amount }: { id: string; who: string; amount: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function go() {
    if (!confirm(`Did ${who} pay back ${amount}? This can't be undone. Their account stays suspended until you lift it under Strikes.`)) return;
    setBusy(true);
    const { error } = await createClient().rpc("settle_debt", { p_debt: id });
    if (!error) await tidyMoney();
    setBusy(false);
    if (error) alert(error.message);
    router.refresh();
  }
  return (
    <button type="button" disabled={busy} onClick={go} className={look}>
      Paid back
    </button>
  );
}
