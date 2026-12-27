import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { WeeklyMotto } from "@/components/brand/WeeklyMotto";
import { AppShell } from "@/components/ui/AppShell";
import { getOpenChats } from "@/lib/deals";
import { getPayoutState } from "@/lib/payouts";
import { canQuote, getShopperDashboard } from "@/lib/requests";
import { SetupCard } from "./SetupCard";
import { PageTitle, Paused, RequestList, shopperGate } from "./shared";

export const metadata: Metadata = { title: "Shopper" };

// The shopper's home: what needs doing, then the newest requests.
export default function Page() {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Home />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Home() {
  const { me, notice } = await shopperGate("/shopper");
  if (!me) return notice;
  const [board, chats, payout] = await Promise.all([getShopperDashboard(), getOpenChats("shopper"), getPayoutState(me.id)]);
  const needsBank = payout === "none" || payout === "started";
  // to quote: every open request without a quote of mine (a withdrawn one doesn't count), my worlds first
  const toQuote = (board?.requests ?? []).filter(canQuote);
  const waiting = (board?.quotes ?? []).filter((q) => q.status === "pending").length;
  const deals = (chats ?? []).filter((c) => c.role === "shopper").length;

  const tiles = [
    { href: "/shopper/requests", n: toQuote.length, label: "To quote" },
    { href: "/shopper/quotes", n: waiting, label: "Quotes waiting" },
    { href: "/shopper/deals", n: deals, label: "Open deals" },
  ];

  return (
    <>
      <PageTitle sub={`${me.rating !== null ? `★ ${me.rating.toFixed(1)} · ` : ""}${me.finds} finds`}>{`Hey ${me.name}`}</PageTitle>
      <p className="pt-0.5 text-[11px] text-text">
        <WeeklyMotto side="shopper" />
      </p>
      {(me.setupStep !== null || needsBank) && <SetupCard id={me.id} saved={me.setupStep} bank={payout && !needsBank ? "done" : payout} profileDone={!!me.photo && me.bio.trim().length >= 20} />}
      <ul className="mt-4 grid grid-cols-3 gap-2">
        {tiles.map((t) => (
          <li key={t.href}>
            <Link href={t.href} className="block bg-card p-3 text-card-text">
              <b className="block text-[14px] leading-none text-card-heading">{t.n}</b>
              <small className="block pt-1 text-[10px] text-card-muted">{t.label}</small>
            </Link>
          </li>
        ))}
      </ul>
      {me.paused ? (
        <Paused until={me.pausedUntil} />
      ) : (
        <>
          <h2 className="mt-5 text-[10px] font-medium uppercase text-text">Newest requests</h2>
          <RequestList requests={toQuote.slice(0, 3)} />
        </>
      )}
      {toQuote.length > 3 && (
        <Link href="/shopper/requests" className="mt-2 block text-[11px] font-semibold text-heading underline underline-offset-2">
          See all {toQuote.length} requests
        </Link>
      )}
    </>
  );
}
