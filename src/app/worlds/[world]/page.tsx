import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { AskCard } from "@/components/ui/AskCard";
import { ItemList } from "@/components/ui/ItemList";
import { ShopperCard } from "@/components/ui/ShopperCard";
import { WORLDS } from "@/lib/catalog";
import { getItems, getMyWishlist } from "@/lib/items-server";
import { getShoppers } from "@/lib/requests";

export function generateStaticParams() {
  return WORLDS.map((w) => ({ world: w.id }));
}

export async function generateMetadata({ params }: PageProps<"/worlds/[world]">): Promise<Metadata> {
  const { world: id } = await params;
  const world = WORLDS.find((w) => w.id === id);
  return world
    ? { title: world.label, description: `${world.label}: ${world.mood} Request a piece and a personal shopper finds it, checks it's real and delivers it.` }
    : { title: "World" };
}

// One world: its mood, its pieces and the shoppers who cover it
export default function Page({ params }: PageProps<"/worlds/[world]">) {
  return (
    <AppShell>
      <Suspense fallback={<div className="h-[400px]" />}>
        <World params={params} />
      </Suspense>
    </AppShell>
  );
}

async function World({ params }: { params: PageProps<"/worlds/[world]">["params"] }) {
  const { world: id } = await params;
  const world = WORLDS.find((w) => w.id === id);
  if (!world) notFound();
  return (
    <>
      <div className="px-4 pt-4 md:pt-8">
        <h1 className="font-display text-[20px] leading-none text-heading md:text-[22px]">{world.label}</h1>
        <p className="pt-1.5 text-[12px] text-text">{world.mood}</p>
      </div>
      <Suspense fallback={<div className="h-[300px]" />}>
        <Pieces id={id} />
      </Suspense>
    </>
  );
}

async function Pieces({ id }: { id: string }) {
  const [all, shoppers, wishlist] = await Promise.all([getItems(), getShoppers(), getMyWishlist()]);
  const items = all.filter((i) => i.world === id);
  const here = shoppers.filter((s) => s.worlds.includes(id));
  return (
    <>
      {items.length > 0 ? (
        <>
          <ItemList items={items} saved={wishlist.map((w) => w.id)} />
          <AskCard className="mx-4 mt-5" />
        </>
      ) : (
        <AskCard title="Nothing here yet" text="Name a piece and a shopper will find it." className="mx-4 mt-4" />
      )}
      {here.length > 0 && (
        <section className="pt-7">
          <h2 className="font-display px-4 text-[14px] text-heading md:text-[16px]">Shoppers</h2>
          <div className="no-scrollbar flex gap-5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-3 md:gap-x-6 md:gap-y-5 md:overflow-visible lg:grid-cols-4">
            {here.map((s) => (
              <ShopperCard key={s.id} shopper={s} />
            ))}
          </div>
        </section>
      )}
    </>
  );
}
