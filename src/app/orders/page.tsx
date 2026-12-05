import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
import { CHATS, MAX_CHATS } from "@/lib/chats";
import { MY_REQUESTS, SHOPPERS } from "@/lib/sample-data";
import { RateShopper } from "./RateShopper";

export const metadata: Metadata = { title: "Orders" };

// Your requests and orders, newest first. When a deal is delivered you
// can rate the shopper right here. Sample data until accounts exist.
export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <h1 className="font-display text-[22px] text-heading md:text-[26px]">Orders</h1>

        {/* open deal chats (one per accepted quote, up to 3) */}
        <div className="mt-3 flex items-baseline justify-between">
          <h2 className="text-[11px] font-medium uppercase text-text">Chats</h2>
          <span className="text-[11px] text-text">
            {CHATS.length} of {MAX_CHATS} open
          </span>
        </div>
        <ul className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {CHATS.map((c) => {
            const shopper = SHOPPERS.find((s) => s.handle === c.shopper)!;
            const last = c.messages[c.messages.length - 1];
            return (
              <li key={c.id}>
                <Link href={`/chats/${c.id}`} className="flex items-center gap-3 bg-dock p-3 text-white">
                  <ShopperAvatar shopper={shopper} size={38} className="bg-white text-cobalt" />
                  <span className="min-w-0 flex-1">
                    <b className="block truncate text-[13px]">{c.title}</b>
                    <small className="block truncate text-[11.5px] text-white/60">{last.text}</small>
                  </span>
                  <span className="flex-none text-[10px] text-white/50">{last.time}</span>
                </Link>
              </li>
            );
          })}
        </ul>
        <p className="pt-1.5 text-[10.5px] text-text/70">
          A chat opens when you accept a quote and clears when the deal ends.
        </p>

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
                {r.chat && (
                  <Link
                    href={`/chats/${r.chat}`}
                    className="flex items-center justify-between border-t border-card-muted/15 px-4 py-2.5 text-[12.5px] font-semibold text-card-heading"
                  >
                    Open deal chat <span aria-hidden="true">›</span>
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
