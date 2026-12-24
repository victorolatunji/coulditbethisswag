"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { Review } from "@/lib/requests";
import { createClient } from "@/lib/supabase/client";

const SHOWN = 3;
const month = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { month: "short", year: "numeric", timeZone: "UTC" });

// What clients said: the latest 3, the rest one tap away. Admins can remove
// one (its stars leave the average too).
export function ShopperReviews({ reviews, total, own = false }: { reviews: Review[]; total: number; own?: boolean }) {
  const router = useRouter();
  const [all, setAll] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  if (!reviews.length) {
    return <p className="px-4 pt-2 text-[12px] text-text">{own ? "Your ratings show here after your first finished deal." : "No ratings yet."}</p>;
  }
  const shown = all ? reviews : reviews.slice(0, SHOWN);

  async function remove(dealId: string) {
    if (!confirm("Remove this rating and its feedback for good?")) return;
    setBusy(dealId);
    await createClient().from("ratings").delete().eq("deal_id", dealId);
    setBusy(null);
    router.refresh();
  }

  return (
    <>
      <ul className="mx-4 mt-3 divide-y divide-line border-y border-line">
        {shown.map((r, i) => (
          <li key={r.dealId ?? `${r.at}-${i}`} className="py-2">
            {/* who: first name only. Only the client of a delivered deal can rate. */}
            <div className="flex items-center gap-2">
              <span aria-hidden="true" className="grid size-6 flex-none place-items-center rounded-full bg-white text-[10px] font-bold uppercase text-cobalt">
                {Array.from(r.reviewer)[0]}
              </span>
              <span className="min-w-0">
                <span className="flex items-center gap-1.5">
                  <b className="truncate text-[11px] font-semibold leading-tight text-heading">
                    {r.reviewer}
                    {r.mine && " (you)"}
                  </b>
                  <span className="flex-none border border-line px-1 text-[9px] leading-[14px] text-text">Verified deal</span>
                </span>
                <span className="block text-[10px] leading-tight text-text">
                  <span className="text-heading" role="img" aria-label={`${r.stars} out of 5 stars`}>
                    {"★".repeat(r.stars)}
                    <span className="text-text/40">{"★".repeat(5 - r.stars)}</span>
                  </span>{" "}
                  · {month(r.at)}
                </span>
              </span>
            </div>
            {r.note && <p className="whitespace-pre-line break-words pt-1 text-[11px] leading-snug text-text">{r.note}</p>}
            {r.dealId && (
              <button
                type="button"
                disabled={busy === r.dealId}
                onClick={() => remove(r.dealId!)}
                className="mt-1 text-[10px] text-down underline underline-offset-2 disabled:opacity-50"
              >
                {busy === r.dealId ? "Removing…" : "Remove (admin)"}
              </button>
            )}
          </li>
        ))}
      </ul>
      {reviews.length > SHOWN && (
        <button type="button" onClick={() => setAll(!all)} className="mx-4 mt-2 text-[11px] text-text underline underline-offset-2">
          {all ? "Show less" : `See all ${total}`}
        </button>
      )}
    </>
  );
}
