import Link from "next/link";
import { getPayoutState, refreshPayout, type PayoutState } from "@/lib/payouts";

const TEXT: Record<PayoutState, { line: string; button: string }> = {
  none: { line: "Add your bank details so we can pay you.", button: "Add bank details" },
  started: { line: "Almost there. Stripe still needs a few details.", button: "Finish bank details" },
  checking: { line: "Stripe is checking your details.", button: "See my details" },
  ready: { line: "Your bank details are in. We can pay you.", button: "See my payouts" },
};

// Getting paid, on the shopper's Profile. Nothing where payments aren't set up.
export async function PayoutCard({ shopperId, suspended }: { shopperId: string; suspended: boolean }) {
  let state = await getPayoutState(shopperId);
  if (!state) return null;
  // suspended: the page behind the button is closed, so our team helps instead
  if (suspended && (state === "none" || state === "started")) return null;
  // Stripe may have finished checking since last time
  if (state === "checking") state = (await refreshPayout(shopperId).catch(() => null))?.state ?? state;
  const { line, button } = TEXT[state];
  const todo = state === "none" || state === "started";
  return (
    <section aria-label="Getting paid" className="mt-3 bg-card p-4 text-card-text">
      <h2 className="text-[12px] font-semibold text-card-heading">Getting paid</h2>
      <p className="mt-1 text-[11px] text-card-muted">
        {state === "ready" && "✓ "}
        {line}
      </p>
      {!suspended && (
        <Link
          href="/shopper/profile/paid"
          className={`mt-2.5 flex h-9 items-center justify-center text-[11px] font-semibold ${todo ? "bg-card-accent text-card-accent-text" : "border border-card-accent text-card-heading"}`}
        >
          {button}
        </Link>
      )}
    </section>
  );
}
