import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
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
        <ul className="mt-3 space-y-2.5">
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
                    className={`flex-none px-2 py-0.5 text-[10.5px] font-bold uppercase ${delivered ? "bg-surface text-surface-text" : "bg-cobalt text-white"}`}
                  >
                    {r.state}
                  </span>
                </div>
                {shopper && (
                  <Link href={`/shoppers/${shopper.handle}`} className="flex items-center gap-2 px-4 pb-3.5 pt-2.5">
                    <ShopperAvatar shopper={shopper} size={26} className="bg-cobalt text-white" />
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
