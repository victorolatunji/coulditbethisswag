import Link from "next/link";
import { Suspense } from "react";
import { WeeklyMotto } from "@/components/brand/WeeklyMotto";
import { AppShell } from "@/components/ui/AppShell";
import { AskCard } from "@/components/ui/AskCard";
import { heatMove, MoveMark } from "@/components/ui/HeatChart";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { HomeOrderStrip } from "@/components/ui/OrderTracker";
import { ProductRail } from "@/components/ui/ProductCard";
import { ShopperCard } from "@/components/ui/ShopperCard";
import { worldsFor } from "@/lib/catalog";
import { getOpenChats } from "@/lib/deals";
import { getHeat } from "@/lib/heat";
import { getMyProfile } from "@/lib/profile";
import { getRadar } from "@/lib/radar";
import { getMyRequests, getShoppers } from "@/lib/requests";
import { SITE_TAGLINE } from "@/lib/site";

const HOME_MAX = 8;
const HEAT_MAX = 11;

export default function Home() {
  return (
    <AppShell>
      {/* desktop: main column + Heat Chart side column. Phone: one column. */}
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_260px] md:gap-6 md:pt-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
        <div className="min-w-0">
          <Suspense fallback={<div className="h-[38px]" />}>
            <Worlds />
          </Suspense>

          {/* greeting */}
          <div className="px-4 pt-3 text-[12px] font-medium text-heading md:pt-5">
            <Suspense fallback="Hey">
              <Hey />
            </Suspense>
            <h1 className="text-[11px] font-medium text-heading">{SITE_TAGLINE}, worldwide</h1>
            <p className="text-[11px] font-normal text-text"><WeeklyMotto side="client" /></p>
          </div>

          {/* your live order, then a request waiting on quotes */}
          <Suspense>
            <LiveOrder />
          </Suspense>
          <Suspense>
            <OpenRequest />
          </Suspense>

          {/* On the radar: swipe rail on phone, grid from tablet up */}
          <section className="pt-4 md:pt-6">
            <div className="flex items-baseline justify-between px-4">
              <h2 className="font-display text-[13px] text-heading md:text-[14px]">On the radar</h2>
              <Link href="/search" className="text-[11px] opacity-75 hover:opacity-100">
                See all
              </Link>
            </div>
            <Suspense fallback={<div className="h-[150px]" />}>
              <Radar />
            </Suspense>
          </section>

          <Suspense>
            <Shoppers />
          </Suspense>
        </div>

        {/* Heat Chart: under the page on phone, outlined side card on desktop */}
        <aside className="pt-5 md:mx-4 md:mt-1.5 md:self-start md:border md:border-line md:pb-4 md:pt-4">
          <h2 className="px-4 font-display text-[13px] text-heading md:text-[14px]">Heat Chart</h2>
          <Suspense fallback={<div className="h-9" />}>
            <Heat />
          </Suspense>
        </aside>
      </div>
    </AppShell>
  );
}

// every world opens its page, the ones you're into first
async function Worlds() {
  const me = await getMyProfile();
  return (
    <nav aria-label="Worlds" className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pt-1.5 md:flex-wrap">
      {worldsFor(me?.worlds ?? []).map((w) => (
        <Link key={w.id} href={`/worlds/${w.id}`} className="flex h-7 flex-none items-center border border-line px-3 text-[11px] font-medium text-text hover:text-heading">
          {w.label}
        </Link>
      ))}
    </nav>
  );
}

// your name once you're signed in
async function Hey() {
  const me = await getMyProfile();
  return <span className="block truncate">Hey {me?.name || "there"}</span>;
}

// your newest request that's still taking quotes
// the newest open order as a slim live strip; nothing when there isn't one
// (or if it can't be read: the rest of Home carries on)
async function LiveOrder() {
  const deals = await getOpenChats("client").catch(() => null);
  if (!deals?.length) return null;
  return <HomeOrderStrip deals={deals} />;
}

async function OpenRequest() {
  const open = ((await getMyRequests().catch(() => null)) ?? []).filter((r) => !r.deal && (r.status === "open" || r.status === "quoted"));
  if (!open.length) return null;
  // a quote ready comes before one still waiting
  const ready = (r: (typeof open)[number]) => r.quotes.some((q) => q.status === "pending");
  const r = open.find(ready) ?? open[0];
  const quoted = ready(r);
  return (
    <div className="mx-4 mt-3 md:max-w-[460px]">
      <Link href="/orders" className="flex items-center gap-2.5 border border-line px-2.5 py-1.5 text-heading hover:border-heading">
        <ItemPhoto src={r.photo ?? undefined} px={48} className="size-9 flex-none" />
        <span className="min-w-0">
          <b className="block truncate text-[11px]">{r.title}</b>
          <small className="block text-[10px] text-text">{quoted ? "Quote ready · tap to review" : "Waiting for quotes"}</small>
        </span>
        <span className="ml-auto font-bold text-heading" aria-hidden="true">›</span>
      </Link>
      {open.length > 1 && (
        <Link href="/orders?tab=requests" className="mt-1 inline-block text-[10px] text-text underline underline-offset-2">
          +{open.length - 1} more {open.length === 2 ? "request" : "requests"}
        </Link>
      )}
    </div>
  );
}

// what people want most right now, then every other item takes turns
async function Radar() {
  const items = await getRadar();
  if (!items.length) return <AskCard title="Nothing here yet" text="Name a piece and a shopper will find it." className="mx-4 mt-3" />;
  return <ProductRail items={items} />;
}

// the top of the weekly chart, or our picks (no ranks) while it's empty
async function Heat() {
  const { chart, picks } = await getHeat();
  const rows = chart.length ? chart.slice(0, HEAT_MAX) : picks.slice(0, HEAT_MAX).map((item) => ({ item, rank: null }));
  if (!rows.length) return <p className="px-4 pt-1 text-[11px] text-text">The first chart is coming.</p>;
  return (
    <>
      <ul className="pt-1">
        {rows.map(({ item: i, ...row }) => (
          <li key={i.id}>
            <Link href={`/p/${i.id}`} className="flex items-center gap-2.5 px-4 py-1.5">
              {row.rank !== null && <span className="w-5 flex-none text-center font-display text-[13px] leading-none text-heading">{row.rank}</span>}
              <ItemPhoto src={i.photos[0]} px={48} className="size-8 flex-none" />
              <span className="min-w-0 text-[11px] font-semibold leading-tight text-heading">
                <span className="block truncate">{i.name}</span>
                <span className="block truncate text-[10px] font-normal text-text">{i.brand}</span>
              </span>
              {row.rank !== null && (
                <span className="ml-auto flex-none">
                  <MoveMark {...heatMove(row)} />
                </span>
              )}
            </Link>
          </li>
        ))}
      </ul>
      <Link href="/heat" className="mx-4 mt-1 inline-block text-[11px] text-text underline-offset-2 hover:underline">
        See all
      </Link>
    </>
  );
}

async function Shoppers() {
  const shoppers = await getShoppers();
  if (!shoppers.length) return null;
  return (
    <section className="pt-5 md:pt-6">
      <div className="flex items-baseline justify-between px-4">
        <h2 className="font-display text-[13px] text-heading md:text-[14px]">Shoppers</h2>
        <Link href="/shoppers" className="text-[11px] opacity-75 hover:opacity-100">
          Meet them
        </Link>
      </div>
      <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-3 md:gap-3 md:overflow-visible lg:grid-cols-4">
        {shoppers.slice(0, HOME_MAX).map((s) => (
          <ShopperCard key={s.id} shopper={s} />
        ))}
      </div>
    </section>
  );
}
