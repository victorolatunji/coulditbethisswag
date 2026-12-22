import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { AppShell } from "@/components/ui/AppShell";
import { ProductRail } from "@/components/ui/ProductCard";
import { ShopperCard } from "@/components/ui/ShopperCard";
import { StatusPill, type ItemStatus } from "@/components/ui/StatusPill";
import { WORLDS } from "@/lib/catalog";
import { getItem, getItems, getMyWishlist } from "@/lib/items-server";
import { getShoppers } from "@/lib/requests";
import { Photos } from "./Photos";
import { WishlistButton } from "./WishlistButton";

// What each status means for the client. Still no prices: the quote has them.
const STATUS_NOTES: Record<ItemStatus, { title: string; body: string }> = {
  sourceable: {
    title: "Sourceable",
    body: "Usually easy to find. Quotes within a day.",
  },
  rare: {
    title: "Rare",
    body: "Hard to find. Can take a little longer.",
  },
  resale: {
    title: "Resale",
    body: "Resale only. Checked before it ships.",
  },
};

export async function generateMetadata({ params }: PageProps<"/p/[id]">): Promise<Metadata> {
  const item = await getItem((await params).id);
  return item
    ? {
        title: `${item.name}, ${item.brand}`,
        description: `Request the ${item.brand} ${item.name}. A personal shopper finds it, checks it's real and delivers it to you.`,
        openGraph: { images: [item.photos[0]] },
      }
    : { title: "Piece" };
}

export default function Page({ params }: PageProps<"/p/[id]">) {
  return (
    <AppShell>
      <Suspense fallback={<div className="mx-4 mt-6 h-[60dvh] bg-white/5" />}>
        <ProductDetail params={params} />
      </Suspense>
    </AppShell>
  );
}

// Reads the URL, so it streams in behind Suspense (keeps navigation instant).
async function ProductDetail({ params }: { params: PageProps<"/p/[id]">["params"] }) {
  const item = await getItem((await params).id);
  if (!item) notFound();

  const [items, allShoppers, wishlist] = await Promise.all([getItems(), getShoppers(), getMyWishlist()]);
  const world = WORLDS.find((w) => w.id === item.world);
  const note = STATUS_NOTES[item.status];
  const shoppers = allShoppers.filter((s) => s.worlds.includes(item.world)).slice(0, 8);
  const more = items.filter((i) => i.id !== item.id && i.world === item.world).slice(0, 4);
  const onWishlist = wishlist.some((w) => w.id === item.id);

  return (
    <>
      {/* breadcrumb */}
      <nav aria-label="Breadcrumb" className="px-4 pt-3 text-[11.5px] text-text md:pt-6">
        <Link href="/search" className="hover:text-heading">
          Search
        </Link>
        {world && (
          <>
            {" / "}
            <Link href={`/worlds/${world.id}`} className="hover:text-heading">
              {world.label}
            </Link>
          </>
        )}
      </nav>

      <div className="md:grid md:grid-cols-[minmax(0,1fr)_380px] md:gap-8 md:pt-3 lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* photos: swipe through them */}
        <div className="relative mx-4 mt-2 md:mt-0">
          <Photos photos={item.photos} name={`${item.brand} ${item.name}`} />
          <StatusPill status={item.status} className="absolute left-3 top-3" />
        </div>

        {/* details */}
        <div className="px-4 pt-4 md:pt-0">
          <p className="text-[12px] text-text">{item.brand}</p>
          <h1 className="text-[20px] font-semibold leading-tight text-heading md:text-[24px]">{item.name}</h1>
          {world && (
            <Link href={`/worlds/${world.id}`} className="inline-block pt-1 text-[12px] text-text underline underline-offset-2 hover:text-heading">
              {world.label}
            </Link>
          )}
          {item.description && <p className="whitespace-pre-line pt-3 text-[13px] text-text">{item.description}</p>}

          {item.sizes.length > 0 && (
            <div className="mt-4">
              <p className="text-[11px] font-medium uppercase text-text">Sizes you can request</p>
              <ul className="flex flex-wrap gap-1.5 pt-2">
                {item.sizes.map((s) => (
                  <li key={s}>
                    <Link
                      href={`/request?item=${item.id}&size=${encodeURIComponent(s)}`}
                      className="flex h-8 items-center border border-line px-3 text-[12px] font-medium text-heading hover:border-heading"
                    >
                      {s}
                    </Link>
                  </li>
                ))}
              </ul>
            </div>
          )}

          <div className="mt-4 border border-line p-3">
            <p className="text-[11px] font-medium uppercase text-text">Status</p>
            <p className="text-[13.5px] font-semibold text-heading">{note.title}</p>
            <p className="pt-0.5 text-[12.5px] text-text">{note.body}</p>
          </div>

          <div className="mt-4 grid gap-2">
            <Link
              href={`/request?item=${item.id}`}
              className="flex h-11 items-center justify-center gap-2 bg-accent text-[14px] font-semibold text-accent-text"
            >
              <QuestionMark size={16} /> Request this
            </Link>
            <WishlistButton key={item.id} itemId={item.id} saved={onWishlist} />
          </div>

          <ul className="mt-4 space-y-1 text-[12px] text-text">
            <li>✓ Authenticated by your shopper before it ships</li>
            <li>✓ Price comes in your personal quote, no surprises</li>
            <li>✓ Tracked delivery worldwide</li>
          </ul>
        </div>
      </div>

      {/* who can find it */}
      {shoppers.length > 0 && (
        <section className="pt-7">
          <h2 className="font-display px-4 text-[16px] text-heading md:text-[18px]">Shoppers for this</h2>
          <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
            {shoppers.map((s) => (
              <ShopperCard key={s.handle} shopper={s} />
            ))}
          </div>
        </section>
      )}

      {/* more like this */}
      {more.length > 0 && (
        <section className="pt-7">
          <h2 className="font-display px-4 text-[16px] text-heading md:text-[18px]">More in {world?.label}</h2>
          <ProductRail items={more} />
        </section>
      )}
    </>
  );
}
