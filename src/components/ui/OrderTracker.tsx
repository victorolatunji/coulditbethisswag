"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { DEAL_STAGES, stageName } from "@/lib/chats";
import { freshen, useComingBack } from "@/lib/fresh";
import { createClient } from "@/lib/supabase/client";
import { ItemPhoto } from "./ItemPhoto";

export type TrackedDeal = {
  id: string;
  title: string;
  stage: number; // index in DEAL_STAGES
  reviewing: boolean; // Checked waits for our team
  held?: boolean; // our team stopped it: Checking
  off?: boolean; // the shopper is suspended: nothing to open
  hold: string | null;
  picture: { src: string; cutOut: boolean } | null;
  other: { name: string };
  unread: number; // messages since you last opened it
  newest: string | null; // the newest of them
};

// what happens next, for each stage, as each side sees it
const NEXT: Record<"client" | "shopper", string[]> = {
  client: ["Next: your shopper starts sourcing", "Next: checked before it ships", "Next: it ships to you, tracked", "Next: delivered to you", "Confirm delivery and rate shopper"],
  shopper: ["Next: mark as Sourcing", "Next: mark as Checked", "Next: mark as Shipped", "Next: mark as Delivered", "Waiting for the client to confirm delivery"],
};

const next = (d: TrackedDeal, side: "client" | "shopper") =>
  d.reviewing ? (side === "client" ? "Our team is reviewing it before it ships" : "Our team is reviewing your receipt") : NEXT[side][d.stage];

// refresh the page when a line lands in any of these deals (a stage move or
// a hold posts one), and on coming back to the app, since a phone drops the
// live link while the app is in the background
function useLiveDeals(deals: TrackedDeal[], key: string) {
  const router = useRouter();
  const ids = useMemo(() => deals.map((d) => d.id).join(","), [deals]);
  useEffect(() => {
    if (!ids) return;
    const supabase = createClient();
    let t: ReturnType<typeof setTimeout> | undefined;
    const channel = supabase
      .channel(`tracker:${key}`)
      .on("postgres_changes", { event: "INSERT", schema: "public", table: "messages", filter: `deal_id=in.(${ids})` }, () => {
        clearTimeout(t);
        t = setTimeout(() => freshen(router.refresh), 400); // a stage move can bring a few lines at once
      })
      .subscribe();
    return () => {
      clearTimeout(t);
      supabase.removeChannel(channel);
    };
  }, [ids, key, router]);
  useComingBack(() => {
    if (ids) freshen(router.refresh);
  });
}

// Live order cards, like a ride or delivery tracker: the piece, where the
// order is, and what's next. Tapping opens the deal.
export function OrderTracker({ deals, side, base }: { deals: TrackedDeal[]; side: "client" | "shopper"; base: string }) {
  useLiveDeals(deals, side);
  return (
    <ul className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
      {deals.map((d) => {
        const done = d.stage === DEAL_STAGES.length - 1;
        return (
          <li key={d.id}>
            <Card href={d.off ? null : `${base}/${d.id}`}>
              <div className="flex items-center gap-2.5">
                <span className="grid size-10 flex-none place-items-center overflow-hidden bg-white">
                  {d.picture?.cutOut ? (
                    <ItemPhoto src={d.picture.src} alt="" px={48} className="max-h-9 w-9" />
                  ) : d.picture ? (
                    // a private link that expires, shown as it is
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.picture.src} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="text-cobalt">
                      <QuestionMark size={18} />
                    </span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="flex items-center gap-1.5">
                    <b className="truncate text-[11px]">{d.title}</b>
                    {d.unread > 0 && <MessageCount n={d.unread} />}
                  </span>
                  {d.unread > 0 && d.newest ? (
                    <small className="block truncate text-[10px] font-semibold text-white">{d.newest}</small>
                  ) : (
                    <small className="block truncate text-[10px] text-white/60">with {d.other.name}</small>
                  )}
                </span>
                <span className="flex flex-none items-center gap-1.5 text-[10px] font-bold uppercase">
                  <LiveLight deal={d} />
                  {stageName(d.stage, d.reviewing, d.held)}
                </span>
              </div>

              {/* the steps */}
              <div className="mt-2 grid grid-cols-5 gap-0.5" aria-label={`Step ${d.stage + 1} of ${DEAL_STAGES.length}: ${stageName(d.stage, d.reviewing, d.held)}`}>
                {DEAL_STAGES.map((s, i) => (
                  <span key={s} className={`h-[3px] ${i <= d.stage ? "bg-white" : "bg-white/20"}`} />
                ))}
              </div>

              {/* what's next, or what's holding it */}
              <p className={`mt-1 truncate text-[10px] ${d.hold || (done && side === "client") ? "font-semibold text-white" : "text-white/60"}`}>
                {d.hold ?? next(d, side)}
              </p>
            </Card>
          </li>
        );
      })}
    </ul>
  );
}

function Card({ href, children }: { href: string | null; children: React.ReactNode }) {
  if (!href) return <div className="bg-dock p-2.5 text-white opacity-50">{children}</div>;
  return (
    <Link href={href} className="block bg-dock p-2.5 text-white">
      {children}
    </Link>
  );
}

// Home: one slim strip for the most recently updated order, with a thin
// step bar.
export function HomeOrderStrip({ deals }: { deals: TrackedDeal[] }) {
  useLiveDeals(deals, "home");
  const d = deals[0];
  if (!d) return null;
  return (
    <div className="mx-4 mt-3 md:max-w-[460px]">
      <Link href={`/chats/${d.id}`} className="block bg-dock px-2.5 py-2 text-white">
        <span className="flex items-center gap-2.5">
          <span className="grid size-9 flex-none place-items-center overflow-hidden bg-white">
            {d.picture?.cutOut ? (
              <ItemPhoto src={d.picture.src} px={48} className="max-h-8 w-8" />
            ) : d.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.picture.src} alt="" className="size-full object-cover" />
            ) : null}
          </span>
          <span className="min-w-0 flex-1">
            <span className="flex items-center gap-1.5">
              <b className="truncate text-[11px]">{d.title}</b>
              {d.unread > 0 && <MessageCount n={d.unread} />}
            </span>
            <small className={`flex items-center gap-1.5 truncate text-[10px] ${d.hold ? "font-semibold text-white" : "text-white/60"}`}>
              <LiveLight deal={d} />
              <span className="truncate">
                <b className="font-bold uppercase text-white">{stageName(d.stage, d.reviewing, d.held)}</b> · {d.hold ?? next(d, "client")}
              </span>
            </small>
          </span>
          <span className="font-bold" aria-hidden="true">›</span>
        </span>
        <span className="mt-1.5 grid grid-cols-5 gap-0.5" aria-hidden="true">
          {DEAL_STAGES.map((s, i) => (
            <span key={s} className={`h-0.5 ${i <= d.stage ? "bg-white" : "bg-white/20"}`} />
          ))}
        </span>
      </Link>
      {deals.length > 1 && (
        <Link href="/orders?tab=orders" className="mt-1 inline-block text-[10px] text-text underline underline-offset-2">
          +{deals.length - 1} more {deals.length === 2 ? "order" : "orders"}
        </Link>
      )}
    </div>
  );
}

// the light's colour for each step: amber, amber, green, green, green (ended deals have no card)
const LIGHT = ["text-[#F5B54A]", "text-[#F5B54A]", "text-up", "text-up", "text-up"];

// a small light that breathes while the order is moving; still when it's on
// hold or delivered (and for anyone who turned motion off)
function LiveLight({ deal }: { deal: TrackedDeal }) {
  const moving = !deal.hold && deal.stage < DEAL_STAGES.length - 1;
  return (
    <span
      className={`size-1.5 flex-none rounded-full bg-current ${deal.hold ? "text-white/40" : LIGHT[deal.reviewing ? 1 : deal.stage]} ${moving ? "live-light" : ""}`}
      aria-label={moving ? "Live" : undefined}
    />
  );
}

// new messages since you last opened the chat: a small red speech bubble
// with how many, so it can't be read as a new item or order
function MessageCount({ n }: { n: number }) {
  const label = `${n} new message${n === 1 ? "" : "s"}`;
  return (
    <span className="flex flex-none items-center gap-0.5 bg-[#E5262B] px-1 py-0.5 text-[9px] font-bold leading-none text-white" aria-label={label} title={label}>
      <svg viewBox="0 0 12 12" className="size-2.5" aria-hidden="true">
        <path d="M1 1.5h10v7H5l-2.5 2.2V8.5H1z" fill="currentColor" />
      </svg>
      {n > 9 ? "9+" : n}
    </span>
  );
}
