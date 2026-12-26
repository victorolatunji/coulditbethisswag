import type { Metadata, Viewport } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getPayoutState, refreshPayout } from "@/lib/payouts";
import { shopperGate } from "../../shared";
import { PaidTop, PayoutForm } from "./PayoutForm";

export const metadata: Metadata = { title: "Getting paid" };

// iPhones zoom in on small fields. The rest of the app stops that at the
// first tap, but taps in Stripe's form never reach us, so it's set from the start.
export const viewport: Viewport = { maximumScale: 1 };

// The title and the steps stay on top and the form's box never gets smaller
// than the screen. The page itself scrolls, not a box inside it: that way
// iPhones bring the field being typed in above the keyboard.
export default function Page() {
  return (
    <AppShell shopper fill>
      <div className="flex min-h-[calc(100svh-var(--safe-top))] flex-col px-4 pb-[calc(10px+env(safe-area-inset-bottom,0px))] md:mx-auto md:min-h-[calc(100svh-65px)] md:max-w-[560px] md:px-0 md:pb-6 md:pt-6">
        <Suspense
          fallback={
            <>
              <PaidTop />
              <div className="flex-1 bg-card/10" />
            </>
          }
        >
          <Paid />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Paid() {
  const { me, notice } = await shopperGate("/shopper/profile/paid");
  if (!me)
    return (
      <>
        <PaidTop />
        {notice}
      </>
    );
  const saved = await getPayoutState(me.id);
  if (!saved) redirect("/shopper/profile"); // payments aren't set up here
  const start = { state: saved, needs: [] };
  return <PayoutForm key={me.id} userId={me.id} start={saved === "none" ? start : await refreshPayout(me.id).catch(() => start)} />;
}
