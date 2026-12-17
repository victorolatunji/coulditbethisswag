"use client";

import Link from "next/link";
import { useState } from "react";
import { chatTime, initials, timeLeft } from "@/lib/chats";
import type { OpenRequest, Quote } from "@/lib/requests";

type MyQuote = Quote & { requestId: string; requestTitle: string };
type Deal = {
  id: string;
  title: string;
  other: { name: string; photo: string | null };
  last: { body: string } | null;
  hold: string | null;
  at: string;
};

const TABS = ["Requests", "My quotes", "Deals"] as const;

const QUOTE_STATUS: Record<Quote["status"], string> = {
  pending: "Waiting",
  expired: "Expired",
  accepted: "Accepted",
  declined: "Declined",
  withdrawn: "Withdrawn",
};

export function ShopperTabs({ requests, quotes, deals }: { requests: OpenRequest[]; quotes: MyQuote[]; deals: Deal[] }) {
  const [tab, setTab] = useState<(typeof TABS)[number]>("Requests");
  const toQuote = requests.filter((r) => !r.myQuote);
  const counts = { Requests: toQuote.length, "My quotes": quotes.filter((q) => q.status === "pending").length, Deals: deals.length };

  return (
    <>
      <div role="tablist" className="mt-4 flex border-b border-line">
        {TABS.map((t) => (
          <button
            key={t}
            role="tab"
            type="button"
            aria-selected={tab === t}
            onClick={() => setTab(t)}
            className={`-mb-px flex-1 border-b-2 py-2.5 text-[13px] font-semibold ${tab === t ? "border-heading text-heading" : "border-transparent text-text"}`}
          >
            {t} {counts[t] > 0 && <span className="text-[11px] font-normal">({counts[t]})</span>}
          </button>
        ))}
      </div>

      {tab === "Requests" && (
        <List empty="No open requests right now. New ones show up here.">
          {toQuote.map((r) => (
            <li key={r.id}>
              <Link href={`/shopper/requests/${r.id}`} className="block bg-card p-3.5 text-card-text">
                <div className="flex items-start justify-between gap-3">
                  <b className="text-[14px] leading-tight">{r.title}</b>
                  {r.toMe && <span className="flex-none bg-card-accent px-2 py-0.5 text-[10px] font-bold uppercase text-card-accent-text">For you</span>}
                </div>
                <p className="pt-1 text-[11.5px] text-card-muted">
                  {[r.world, r.details, r.shipTo && `to ${r.shipTo}`].filter(Boolean).join(" · ")}
                </p>
                <span className="mt-2.5 inline-block border border-card-accent px-3 py-1.5 text-[12px] font-semibold text-card-heading">Send a quote</span>
              </Link>
            </li>
          ))}
        </List>
      )}

      {tab === "My quotes" && (
        <List empty="You haven't sent any quotes yet.">
          {quotes.map((q) => (
            <li key={q.id}>
              <Link href={`/shopper/requests/${q.requestId}`} className="flex items-center justify-between gap-3 bg-card p-3.5 text-card-text">
                <span className="min-w-0">
                  <b className="block truncate text-[14px]">{q.requestTitle}</b>
                  <small suppressHydrationWarning className="block text-[11.5px] text-card-muted">
                    {q.totalLabel} · {q.status === "pending" ? `${timeLeft(q.expiresAt, 0)} left` : QUOTE_STATUS[q.status]}
                  </small>
                </span>
                <span className="flex-none border border-card-accent px-3 py-1.5 text-[12px] font-semibold text-card-heading">
                  {q.status === "pending" ? "Edit" : q.status === "expired" ? "Renew" : "View"}
                </span>
              </Link>
            </li>
          ))}
        </List>
      )}

      {tab === "Deals" && (
        <List empty="No open deals. A deal chat opens when a client accepts your quote.">
          {deals.map((c) => (
            <li key={c.id}>
              <Link href={`/chats/${c.id}`} className="flex items-center gap-3 bg-dock p-3 text-white">
                <span className="grid size-[38px] flex-none place-items-center overflow-hidden rounded-full bg-white text-[11px] font-bold text-cobalt">
                  {c.other.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.other.photo} alt="" className="size-full object-cover" />
                  ) : (
                    initials(c.other.name)
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[13px]">{c.title}</b>
                  <small className={`block truncate text-[11.5px] ${c.hold ? "font-semibold text-white" : "text-white/60"}`}>
                    {c.hold ?? c.last?.body ?? `with ${c.other.name}`}
                  </small>
                </span>
                <span className="flex-none text-[10px] text-white/50">{chatTime(c.at)}</span>
              </Link>
            </li>
          ))}
        </List>
      )}
    </>
  );
}

function List({ empty, children }: { empty: string; children: React.ReactNode[] }) {
  if (!children.length) return <p className="mt-3 bg-card p-4 text-[12.5px] text-card-muted">{empty}</p>;
  return <ul className="mt-3 space-y-2">{children}</ul>;
}
