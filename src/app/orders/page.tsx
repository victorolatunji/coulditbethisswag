import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { Suspense } from "react";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
import { chatTime, initials, MAX_CHATS } from "@/lib/chats";
import { getOpenChats } from "@/lib/deals";
import { MY_REQUESTS, SHOPPERS } from "@/lib/sample-data";
import { RateShopper } from "./RateShopper";

export const metadata: Metadata = { title: "Orders" };

// Your open deal chats (live), then your requests and orders, newest
// first. The requests list is still sample data.
export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <h1 className="font-display text-[22px] text-heading md:text-[26px]">Orders</h1>

        {/* open deal chats (one per accepted quote, up to 3) */}
        <Suspense fallback={<div className="mt-3 h-[84px] bg-dock/60" />}>
          <Chats />
        </Suspense>

        <h2 className="mt-5 text-[11px] font-medium uppercase text-text">Requests and orders</h2>
        <ul className="mt-1.5 space-y-2.5">
          {MY_REQUESTS.map((r) => {
            const shopper = SHOPPERS.find((s) => s.handle === r.shopper);
            const delivered = r.state === "Delivered";
            return (
              <li key={r.id} className="bg-card text-card-text">
                <div className="flex items-start justify-between gap-3 px-4 pt-3.5">
                  <div className="min-w-0">
                    <p className="text-[14px] font-semibold leading-tight">{r.name}</p>
                    <p className="pt-0.5 text-[11.5px] text-card-muted">Requested {r.date}</p>
                  </div>
                  <span
                    className={`flex-none px-2 py-0.5 text-[10.5px] font-bold uppercase ${delivered ? "border border-card-muted/40 text-card-muted" : "bg-card-accent text-card-accent-text"}`}
                  >
                    {r.state}
                  </span>
                </div>
                {shopper && (
                  <Link href={`/shoppers/${shopper.handle}`} className="flex items-center gap-2 px-4 pb-3.5 pt-2.5">
                    <ShopperAvatar shopper={shopper} size={26} className="bg-card-accent text-card-accent-text" />
                    <span className="text-[12px] text-card-muted">
                      Shopper: <b className="font-semibold text-card-text">{shopper.name}</b>, {shopper.city}
                    </span>
                  </Link>
                )}
                {delivered && shopper && <RateShopper name={shopper.name} />}
              </li>
            );
          })}
        </ul>
      </div>
    </AppShell>
  );
}

// your open deal chats, from Supabase
async function Chats() {
  const chats = await getOpenChats();
  return (
    <>
      <div className="mt-3 flex items-baseline justify-between">
        <h2 className="text-[11px] font-medium uppercase text-text">Chats</h2>
        {chats && (
          <span className="text-[11px] text-text">
            {chats.length} of {MAX_CHATS} open
          </span>
        )}
      </div>
      {chats === null ? (
        <Link href="/login?next=/orders" className="mt-1.5 flex items-center justify-between bg-dock p-3 text-[13px] font-semibold text-white">
          Sign in to see your deal chats <span aria-hidden="true">›</span>
        </Link>
      ) : chats.length === 0 ? (
        <p className="mt-1.5 bg-dock p-3 text-[12.5px] text-white/70">No open chats yet.</p>
      ) : (
        <ul className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {chats.map((c) => (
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
                  {c.hold ? (
                    <small className="block truncate text-[11.5px] font-semibold text-white">{c.hold}</small>
                  ) : (
                    <small className="block truncate text-[11.5px] text-white/60">{c.last?.body ?? `with ${c.other.name}`}</small>
                  )}
                </span>
                <span className="flex-none text-[10px] text-white/50">{chatTime(c.at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="pt-1.5 text-[10.5px] text-text/70">A chat opens when you accept a quote and closes when the deal ends.</p>
    </>
  );
}
