import type { Metadata } from "next";
import Link from "next/link";
import type { ShipPrice } from "@/lib/ship-prices";
import { createClient } from "@/lib/supabase/server";
import { AdminPage, Title } from "../../shared";
import { Prices } from "./Prices";

export const metadata: Metadata = { title: "Shipping prices" };

// What the app suggests for shipping in every quote
export default function Page() {
  return (
    <AdminPage>
      <Link href="/admin/deals" className="text-[11px] font-medium text-text underline underline-offset-2">
        ‹ Deals
      </Link>
      <List />
    </AdminPage>
  );
}

async function List() {
  const { data } = await (await createClient()).from("ship_prices").select("parcel, area, speed, price, estimate");
  return (
    <>
      <div className="mt-3">
        <Title>Shipping prices</Title>
      </div>
      <p className="mt-2 text-[11px] text-text">The app suggests these in new quotes, in CA$ with tracking. Shoppers can change them.</p>
      <Prices prices={(data ?? []).map((p) => ({ ...p, price: Number(p.price) })) as ShipPrice[]} />
    </>
  );
}
