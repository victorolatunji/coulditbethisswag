import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { EmptyState } from "@/components/ui/EmptyState";
import { ItemTile } from "@/components/ui/ProductCard";
import { getMyWishlist, getSharedWishlist } from "@/lib/items-server";
import { NO_INDEX, SITE_NAME } from "@/lib/site";

const titleOf = (name: string | null | undefined) => (name ? `${name}'s wishlist` : "A wishlist");

// Only for people with the link: never in search results.
export async function generateMetadata({ params }: PageProps<"/w/[token]">): Promise<Metadata> {
  const list = await getSharedWishlist((await params).token).catch(() => null);
  if (!list) return { ...NO_INDEX, title: titleOf(null) };
  // the line under the title when the link is sent
  const n = list.items.length;
  const description = n ? `${n} ${n === 1 ? "piece" : "pieces"}. Open the list and save what you like.` : "Nothing here yet.";
  return { ...NO_INDEX, title: titleOf(list.name), description, openGraph: { type: "website", siteName: SITE_NAME, locale: "en", description } };
}

// Someone's wishlist, opened from the link they shared (Profile, Share).
// Their first name and the pieces only, as the list is right now.
export default function Page({ params }: PageProps<"/w/[token]">) {
  return (
    <AppShell>
      <Suspense fallback={<div className="h-[400px]" />}>
        <Shared params={params} />
      </Suspense>
    </AppShell>
  );
}

async function Shared({ params }: { params: PageProps<"/w/[token]">["params"] }) {
  const [list, mine] = await Promise.all([getSharedWishlist((await params).token), getMyWishlist()]);
  if (!list) notFound();
  if (!list.items.length) return <EmptyState title="Nothing here yet" body={`${titleOf(list.name)} is empty right now.`} />;
  const saved = new Set(mine.map((i) => i.id)); // the visitor's own hearts
  return (
    <>
      <div className="flex items-baseline gap-2 px-4 pt-4 md:pt-8">
        <h1 className="font-display min-w-0 break-words text-[16px] leading-tight text-heading md:text-[17px]">{titleOf(list.name)}</h1>
        <span className="flex-none text-[11px] text-text">
          {list.items.length} {list.items.length === 1 ? "piece" : "pieces"}
        </span>
      </div>
      <div className="grid grid-cols-3 gap-x-4 gap-y-6 px-4 pt-4 md:grid-cols-5 md:gap-x-6 lg:grid-cols-7">
        {list.items.map((i) => (
          <ItemTile key={i.id} item={i} saved={saved.has(i.id)} />
        ))}
      </div>
    </>
  );
}
