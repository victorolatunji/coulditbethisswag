import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { ProductRail } from "@/components/ui/ProductCard";
import { ShopperCard } from "@/components/ui/ShopperCard";
import type { ItemStatus } from "@/components/ui/StatusPill";
import { WORLDS } from "@/lib/catalog";
import { getItem, getItems, getMyWishlist } from "@/lib/items-server";
import { getShoppers } from "@/lib/requests";
import { ItemBar } from "./ItemBar";
import { Photos } from "./Photos";
import { PickBar } from "./PickBar";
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
  const find = (q: string) => `/search?q=${encodeURIComponent(q)}`;
  const facts: [label: string, value: string | undefined, href?: string][] = [
    ["First released", item.released ? String(item.released) : ""],
    ["Brand", item.brand, find(item.brand)],
    ["Model", item.model, find(item.model)],
    ["Designer", item.designer, find(item.designer)],
    ["Colour", item.colour],
    ["World", world?.label, world && `/worlds/${world.id}`],
    ["Status", note.title],
  ];

  return (
    <>
      <ItemBar key={item.id} itemId={item.id} name={`${item.brand} ${item.name}`} saved={onWishlist} />

      {/* breadcrumb: web only, a phone has its back button */}
      <nav aria-label="Breadcrumb" className="hidden px-4 pt-3 md:block text-[11px] text-text md:pt-6">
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

      {/* phone: one white sheet, like a page in a lookbook. Web: on the cobalt. */}
      <div className="bg-card pb-5 text-card-text md:grid md:grid-cols-[minmax(0,1fr)_340px] md:gap-8 md:bg-transparent md:pb-0 md:pt-3 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 md:mx-4">
          <Photos photos={item.photos} name={`${item.brand} ${item.name}`} />
        </div>

        <div className="px-4 pt-4 md:pt-0">
          <p className="text-[11px] text-card-muted md:text-text">
            {item.brand} · {note.title}
          </p>
          <h1 className="text-[14px] font-semibold leading-tight md:text-[17px] md:text-heading">{item.name}</h1>
          {item.description && <p className="whitespace-pre-line pt-2.5 text-[12px] md:text-text">{item.description}</p>}

          <PickBar key={item.id} item={{ id: item.id, brand: item.brand, world: item.world, sizes: item.sizes }} />
          <div className="mt-2 hidden md:grid">
            <WishlistButton key={item.id} itemId={item.id} saved={onWishlist} />
          </div>

          <dl className="mt-4 text-[11px]">
            {facts.map(
              ([label, value, href]) =>
                value && (
                  <div key={label} className="flex items-baseline justify-between gap-4 py-1.5">
                    <dt className="flex-none text-card-muted md:text-text">{label}</dt>
                    <dd className="text-right font-semibold md:text-heading">
                      {href ? (
                        <Link href={href} className="underline underline-offset-[3px]">
                          {value}
                        </Link>
                      ) : (
                        value
                      )}
                    </dd>
                  </div>
                ),
            )}
          </dl>
          <p className="text-right text-[10px] text-card-muted md:text-text">{note.body}</p>

          <ul className="mt-3 space-y-0.5 border-t border-card-muted/20 pt-3 text-[11px] text-card-muted md:border-line md:text-text">
            <li>✓ Authenticated by your shopper before it ships</li>
            <li>✓ Price comes in your personal quote, no surprises</li>
            <li>✓ Tracked delivery worldwide</li>
          </ul>
        </div>
      </div>

      {/* who can find it */}
      {shoppers.length > 0 && (
        <section className="pt-7">
          <h2 className="font-display px-4 text-[14px] text-heading md:text-[16px]">Shoppers for this</h2>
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
          <h2 className="font-display px-4 text-[14px] text-heading md:text-[16px]">More in {world?.label}</h2>
          <ProductRail items={more} />
        </section>
      )}
    </>
  );
}
