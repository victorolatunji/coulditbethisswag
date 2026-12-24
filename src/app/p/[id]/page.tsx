import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { ProductRail } from "@/components/ui/ProductCard";
import { ShopperCard } from "@/components/ui/ShopperCard";
import type { ItemStatus } from "@/components/ui/StatusPill";
import { worldLabel, WORLDS } from "@/lib/catalog";
import { fullName, splitCredit } from "@/lib/items";
import { getItem, getItems, getMyWishlist } from "@/lib/items-server";
import { getShoppers } from "@/lib/requests";
import { CountView } from "./CountView";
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
  const item = await getItem((await params).id).catch(() => null);
  return item
    ? {
        title: `${item.name}, ${item.brand}`,
        description: `Request the ${fullName(item)}. A personal shopper finds it, checks it's real and delivers it to you.`,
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
  // shoppers in any of its worlds, the ones in its main world first
  const inMain = (s: { worlds: string[] }) => Number(s.worlds.includes(item.world));
  const shoppers = allShoppers
    .filter((s) => s.worlds.some((w) => item.worlds.includes(w)))
    .sort((a, b) => inMain(b) - inMain(a))
    .slice(0, 8);
  const more = items.filter((i) => i.id !== item.id && i.worlds.includes(item.world)).slice(0, 8);
  const onWishlist = wishlist.some((w) => w.id === item.id);
  const about = splitCredit(item.description);
  const find = (q: string) => `/search?q=${encodeURIComponent(q)}`;
  const facts: [label: string, value: string | undefined, href?: string][] = [
    ["First released", item.released ? String(item.released) : ""],
    ["Brand", item.brand, find(item.brand)],
    ["Model", item.model, find(item.model)],
    ["Designer", item.designer, find(item.designer)],
    ["Colour", item.colour],
    ["Status", note.title],
  ];

  return (
    <>
      <CountView itemId={item.id} />
      <ItemBar key={item.id} itemId={item.id} name={fullName(item)} saved={onWishlist} />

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

      {/* the piece on the page itself, no panel. Web: photo left, details right */}
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_340px] md:items-start md:gap-10 md:pt-3 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div className="min-w-0 md:sticky md:top-20">
          <Photos photos={item.photos} name={fullName(item)} />
        </div>

        <div className="px-4 pt-3 md:pt-2">
          <p className="text-[10px] text-text">
            {item.brand} · {note.title}
          </p>
          <h1 className="font-display pt-0.5 text-[17px] leading-tight text-heading md:text-[20px]">{item.name}</h1>
          {about.text && <p className="whitespace-pre-line pt-1.5 text-[12px] text-text">{about.text}</p>}

          <PickBar key={item.id} item={{ id: item.id, brand: item.brand, worlds: item.worlds, sizes: item.sizes }} />
          <div className="hidden pt-1 md:grid">
            <WishlistButton key={item.id} itemId={item.id} saved={onWishlist} />
          </div>

          {/* the facts, like a tag */}
          <dl className="mt-4 grid grid-cols-3 gap-x-3 gap-y-3.5 border-t border-line pt-3.5">
            {facts.map(
              ([label, value, href]) =>
                value && (
                  <div key={label} className="min-w-0 border-l border-line pl-2.5">
                    <dt className="text-[10px] text-text">{label}</dt>
                    <dd className="text-[11px] font-semibold leading-tight text-heading">
                      {href ? (
                        <Link href={href} className="hover:underline">
                          {value} <span aria-hidden="true" className="font-normal text-text">›</span>
                        </Link>
                      ) : (
                        value
                      )}
                    </dd>
                  </div>
                ),
            )}
            <div className="col-span-3 min-w-0 border-l border-line pl-2.5">
              <dt className="text-[10px] text-text">{item.worlds.length > 1 ? "Worlds" : "World"}</dt>
              <dd className="flex flex-wrap gap-x-3 gap-y-1 text-[11px] font-semibold leading-tight text-heading">
                {item.worlds.map((w) => (
                  <Link key={w} href={`/worlds/${w}`} className="hover:underline">
                    {worldLabel(w)} <span aria-hidden="true" className="font-normal text-text">›</span>
                  </Link>
                ))}
              </dd>
            </div>
          </dl>

          <ul className="mt-4 space-y-0.5 text-[11px] text-text">
            <li>✓ {note.body}</li>
            <li>✓ Authenticated by your shopper before it ships</li>
            <li>✓ Price comes in your personal quote, no surprises</li>
            <li>✓ Tracked delivery worldwide</li>
          </ul>
          {about.credit && <p className="pt-3 text-[10px] text-text/70">{about.credit}</p>}
        </div>
      </div>

      {/* who can find it */}
      {shoppers.length > 0 && (
        <section className="pt-7">
          <h2 className="font-display px-4 text-[14px] text-heading md:text-[16px]">Shoppers for this</h2>
          <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-3 md:gap-3 md:overflow-visible lg:grid-cols-4">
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
