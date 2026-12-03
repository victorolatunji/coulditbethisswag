import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { AppShell } from "@/components/ui/AppShell";
import { ProductArt } from "@/components/ui/ProductArt";
import { ProductCard } from "@/components/ui/ProductCard";
import { ShopperCard } from "@/components/ui/ShopperCard";
import { StatusPill, type ItemStatus } from "@/components/ui/StatusPill";
import { SEARCH_ITEMS, SHOPPERS, WISHLIST, WORLDS } from "@/lib/sample-data";
import { WishlistButton } from "./WishlistButton";

// What each status means for the client. Still no prices: the quote has them.
const STATUS_NOTES: Record<ItemStatus, { title: string; body: string }> = {
  sourceable: {
    title: "Sourceable",
    body: "Shoppers can usually find this new or near new. Expect a quote within a day.",
  },
  rare: {
    title: "Rare",
    body: "Few exist or it's long sold out. A shopper will hunt it down through their contacts; it can take a little longer.",
  },
  resale: {
    title: "Resale",
    body: "Only available on the resale market now. Your shopper finds the best pair or piece and authenticates it first.",
  },
};

function findItem(id: string) {
  return SEARCH_ITEMS.find((i) => i.id === id);
}

export function generateStaticParams() {
  return SEARCH_ITEMS.map((i) => ({ id: i.id }));
}

export async function generateMetadata({ params }: PageProps<"/p/[id]">): Promise<Metadata> {
  const item = findItem((await params).id);
  return item ? { title: `${item.name}, ${item.brand}` } : { title: "Piece" };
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
  const item = findItem((await params).id);
  if (!item) notFound();

  const world = WORLDS.find((w) => w.id === item.world);
  const note = STATUS_NOTES[item.status];
  const shoppers = SHOPPERS.filter((s) => s.worlds.includes(item.world));
  const related = SEARCH_ITEMS.filter((i) => i.id !== item.id && i.world === item.world).slice(0, 4);
  const more = related.length
    ? related
    : SEARCH_ITEMS.filter((i) => i.id !== item.id && i.status === item.status).slice(0, 4);
  const onWishlist = WISHLIST.some((w) => w.id === item.id);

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
            <span>{world.label}</span>
          </>
        )}
      </nav>

      <div className="md:grid md:grid-cols-[minmax(0,1fr)_380px] md:gap-8 md:pt-3 lg:grid-cols-[minmax(0,1fr)_420px]">
        {/* picture */}
        <div className="relative mx-4 mt-2 grid aspect-square place-items-center bg-plate md:mt-0 md:aspect-[4/3]">
          <StatusPill status={item.status} className="absolute left-3 top-3" />
          <ProductArt kind={item.art} width={220} />
          <p className="absolute bottom-3 right-3 text-[10.5px] text-surface-muted">Photo comes from your shopper</p>
        </div>

        {/* details */}
        <div className="px-4 pt-4 md:pt-0">
          <p className="text-[12px] text-text">{item.brand}</p>
          <h1 className="text-[20px] font-semibold leading-tight text-heading md:text-[24px]">{item.name}</h1>
          {world && <p className="pt-1 text-[12px] text-text">{world.label} · {world.mood}</p>}

          <div className="mt-4 border border-line p-3">
            <p className="text-[11px] font-medium uppercase text-text">Status</p>
            <p className="text-[13.5px] font-semibold text-heading">{note.title}</p>
            <p className="pt-0.5 text-[12.5px] text-text">{note.body}</p>
          </div>

          <div className="mt-4 grid gap-2">
            <Link
              href={`/request?q=${encodeURIComponent(`${item.brand} ${item.name}`)}`}
              className="flex h-11 items-center justify-center gap-2 bg-accent text-[14px] font-semibold text-accent-text"
            >
              <QuestionMark size={16} /> Request this
            </Link>
            <WishlistButton saved={onWishlist} />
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
          <h2 className="font-display px-4 text-[16px] text-heading md:text-[18px]">
            {related.length ? `More in ${world?.label}` : "You might also like"}
          </h2>
          <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
            {more.map((p) => (
              <ProductCard key={p.id} product={p} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
