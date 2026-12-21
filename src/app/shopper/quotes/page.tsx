import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getShopperDashboard } from "@/lib/requests";
import { type MyQuote, PageTitle, QuoteList, shopperGate } from "../shared";

export const metadata: Metadata = { title: "My quotes" };

// three groups: waiting for the client, won, and the rest
const TABS = [
  { id: "active", label: "Active", has: (q: MyQuote) => q.status === "pending", empty: "No quotes waiting. Find something to quote under Requests." },
  { id: "accepted", label: "Accepted", has: (q: MyQuote) => q.status === "accepted", empty: "No accepted quotes yet. When a client accepts one, it shows here." },
  {
    id: "closed",
    label: "Closed",
    has: (q: MyQuote) => q.status === "expired" || q.status === "declined" || q.status === "withdrawn",
    empty: "Nothing here. Expired, declined and withdrawn quotes show here.",
  },
] as const;

// the line shown after you send, change or withdraw a quote
const DONE: Record<string, string> = {
  sent: "Quote sent. The client has 48 hours to accept it.",
  updated: "Quote updated. The client sees the new prices now.",
  renewed: "Quote renewed. It's open for another 48 hours.",
  withdrawn: "Quote withdrawn. The client can no longer accept it.",
};

const SHOWN = 5;

export default function Page({ searchParams }: PageProps<"/shopper/quotes">) {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Quotes searchParams={searchParams} />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Quotes({ searchParams }: { searchParams: PageProps<"/shopper/quotes">["searchParams"] }) {
  const { me, notice } = await shopperGate("/shopper/quotes");
  if (!me) return notice;
  const sp = await searchParams;
  const pick = (k: string) => (typeof sp[k] === "string" ? (sp[k] as string) : "");
  const tab = TABS.find((t) => t.id === pick("tab")) ?? TABS[0];
  const done = DONE[pick("done")];

  const board = await getShopperDashboard();
  const all = board?.quotes ?? [];
  const quotes = all.filter(tab.has);

  return (
    <>
      <PageTitle sub="Each quote is open for 48 hours.">My quotes</PageTitle>
      {done && (
        <p role="status" className="mt-3 border-l-2 border-heading bg-card px-3 py-2.5 text-[12.5px] font-semibold text-card-heading">
          {done}
        </p>
      )}

      {/* square tabs, with how many are in each */}
      <nav className="mt-4 grid grid-cols-3 border border-line">
        {TABS.map((t) => {
          const on = t.id === tab.id;
          return (
            <Link
              key={t.id}
              href={t.id === "active" ? "/shopper/quotes" : `/shopper/quotes?tab=${t.id}`}
              aria-current={on ? "page" : undefined}
              className={`flex h-9 items-center justify-center text-[12.5px] font-semibold ${on ? "bg-accent text-accent-text" : "text-heading"}`}
            >
              {t.label} ({all.filter(t.has).length})
            </Link>
          );
        })}
      </nav>

      <QuoteList quotes={quotes.slice(0, SHOWN)} empty={tab.empty} />
      {quotes.length > SHOWN && (
        <details className="group">
          <summary className="mt-2 flex h-10 cursor-pointer list-none items-center justify-center border border-line text-[12.5px] font-semibold text-heading group-open:hidden">
            Show {quotes.length - SHOWN} more
          </summary>
          <QuoteList quotes={quotes.slice(SHOWN)} />
        </details>
      )}
    </>
  );
}
