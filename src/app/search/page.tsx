import type { Metadata } from "next";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getItems, getMyWishlist } from "@/lib/items-server";
import { getMyProfile } from "@/lib/profile";
import { SearchView } from "./SearchView";

export const metadata: Metadata = { title: "Search", robots: { index: false, follow: true } };

async function Results() {
  const [items, me, wishlist] = await Promise.all([getItems(), getMyProfile(), getMyWishlist()]);
  return <SearchView items={items} myWorlds={me?.worlds ?? []} saved={wishlist.map((w) => w.id)} />;
}

export default function Page() {
  return (
    <AppShell>
      <Suspense>
        <Results />
      </Suspense>
    </AppShell>
  );
}
