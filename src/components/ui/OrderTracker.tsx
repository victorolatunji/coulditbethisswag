"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useMemo } from "react";
import { DEAL_STAGES } from "@/lib/chats";
import { createClient } from "@/lib/supabase/client";
import { ItemPhoto } from "./ItemPhoto";

export type TrackedDeal = {
  id: string;
  title: string;
  stage: number; // index in DEAL_STAGES
  hold: string | null;
  picture: { src: string; cutOut: boolean } | null;
  other: { name: string };
  unread: boolean; // a message since you last opened it
};

// what happens next, for each stage, as each side sees it
const NEXT: Record<"client" | "shopper", string[]> = {
  client: ["Next: your shopper starts sourcing", "Next: checked before it ships", "Next: it ships to you, tracked", "Next: delivered to you", "Arrived? Rate and finish"],
  shopper: ["Next: mark as Sourcing", "Next: mark as Checked", "Next: mark as Shipped", "Next: mark as Delivered", "Waiting for the client to finish"],
};

// Live order cards, like a ride or delivery tracker: the piece, where the
// order is, and what's next. When the shopper moves a stage (a new chat
// line), every card here refreshes by itself. Tapping opens the deal.
// refresh the page when a line lands in any of these deals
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
        t = setTimeout(() => router.refresh(), 400); // a stage move can bring a few lines at once
      })
      .subscribe();
    return () => {
      clearTimeout(t);
      supabase.removeChannel(channel);
    };
  }, [ids, key, router]);
}

export function OrderTracker({ deals, side, base }: { deals: TrackedDeal[]; side: "client" | "shopper"; base: string }) {
  useLiveDeals(deals, side);
  return (
    <ul className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
      {deals.map((d) => {
        const done = d.stage === DEAL_STAGES.length - 1;
        return (
          <li key={d.id}>
            <Link href={`${base}/${d.id}`} className="block bg-dock p-3 text-white">
              <div className="flex items-center gap-3">
                <span className="grid size-12 flex-none place-items-center overflow-hidden bg-white">
                  {d.picture?.cutOut ? (
                    <ItemPhoto src={d.picture.src} alt="" px={56} className="max-h-11 w-11" />
                  ) : d.picture ? (
                    // a private link that expires, shown as it is
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={d.picture.src} alt="" className="size-full object-cover" />
                  ) : (
                    <span className="text-[16px] font-bold text-cobalt">?</span>
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[12px]">{d.title}</b>
                  <small className="block truncate text-[11px] text-white/60">with {d.other.name}</small>
                </span>
                <span className="flex flex-none items-center gap-1.5 text-[10px] font-bold uppercase">
                  {d.unread && <span className="size-2 rounded-full bg-[#E5262B]" aria-label="New message" />}
                  {DEAL_STAGES[d.stage]}
                </span>
              </div>

              {/* the steps */}
              <div className="mt-2.5 grid grid-cols-5 gap-0.5" aria-label={`Step ${d.stage + 1} of ${DEAL_STAGES.length}: ${DEAL_STAGES[d.stage]}`}>
                {DEAL_STAGES.map((s, i) => (
                  <span key={s} className={`h-1 ${i <= d.stage ? "bg-white" : "bg-white/20"}`} />
                ))}
              </div>

              {/* what's next, or what's holding it */}
              <p className={`mt-1.5 truncate text-[11px] ${d.hold || (done && side === "client") ? "font-semibold text-white" : "text-white/60"}`}>
                {d.hold ?? NEXT[side][d.stage]}
              </p>
            </Link>
          </li>
        );
      })}
    </ul>
  );
}

// Home: one slim strip for the most recently updated order, in the same
// outlined style as the "waiting for quotes" strip, with a thin step bar.
export function HomeOrderStrip({ deals }: { deals: TrackedDeal[] }) {
  useLiveDeals(deals, "home");
  const d = deals[0];
  if (!d) return null;
  return (
    <div className="mx-4 mt-3 md:max-w-[460px]">
      <Link href={`/chats/${d.id}`} className="block border border-line px-2.5 py-1.5 text-heading hover:border-heading">
        <span className="flex items-center gap-2.5">
          <span className="grid size-9 flex-none place-items-center overflow-hidden">
            {d.picture?.cutOut ? (
              <ItemPhoto src={d.picture.src} px={48} className="size-9" />
            ) : d.picture ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={d.picture.src} alt="" className="size-full object-cover" />
            ) : null}
          </span>
          <span className="min-w-0 flex-1">
            <b className="block truncate text-[12px]">{d.title}</b>
            <small className={`block truncate text-[10px] ${d.hold ? "font-semibold text-heading" : "text-text"}`}>
              {DEAL_STAGES[d.stage]} · {d.hold ?? NEXT.client[d.stage]}
            </small>
          </span>
          {d.unread && <span className="size-2 flex-none rounded-full bg-[#E5262B]" aria-label="New message" />}
          <span className="font-bold" aria-hidden="true">›</span>
        </span>
        <span className="mt-1.5 grid grid-cols-5 gap-0.5" aria-hidden="true">
          {DEAL_STAGES.map((s, i) => (
            <span key={s} className={`h-0.5 ${i <= d.stage ? "bg-heading" : "bg-line"}`} />
          ))}
        </span>
      </Link>
      {deals.length > 1 && (
        <Link href="/orders?tab=orders" className="mt-1 inline-block text-[10px] text-text underline underline-offset-2">
          {deals.length - 1} more in Orders
        </Link>
      )}
    </div>
  );
}
