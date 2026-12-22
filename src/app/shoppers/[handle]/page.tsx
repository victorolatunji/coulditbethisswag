import type { Metadata } from "next";
import Link from "next/link";
import { NewBadge, VettedBadge } from "@/components/ui/VettedBadge";
import { Suspense } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { AppShell } from "@/components/ui/AppShell";
import { ProductCard } from "@/components/ui/ProductCard";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
import { getPublicShopper } from "@/lib/requests";
import { SEARCH_ITEMS, SHOPPERS, WORLDS, type World } from "@/lib/sample-data";

export function generateStaticParams() {
  return SHOPPERS.map((s) => ({ handle: s.handle }));
}

export async function generateMetadata({ params }: PageProps<"/shoppers/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const shopper = SHOPPERS.find((s) => s.handle === handle);
  return shopper
    ? { title: `${shopper.name}, shopper in ${shopper.city}`, description: `Request a piece from ${shopper.name}, a personal shopper in ${shopper.city}.` }
    : { title: "Shopper" };
}

// Public shopper profile: who they are, what they shop, what they've found.
export default function Page({ params }: PageProps<"/shoppers/[handle]">) {
  return (
    <AppShell>
      <Suspense fallback={<div className="mx-4 mt-6 h-[60dvh] bg-white/5" />}>
        <ShopperDetail params={params} />
      </Suspense>
    </AppShell>
  );
}

// Reads the URL, so it streams in behind Suspense (keeps navigation instant).
// Real shoppers come from the database; the sample ones stay until
// the shoppers list is real too.
async function ShopperDetail({ params }: { params: PageProps<"/shoppers/[handle]">["params"] }) {
  const { handle } = await params;
  const real = await getPublicShopper(handle);
  const sample = real ? null : SHOPPERS.find((s) => s.handle === handle);
  if (!real && !sample) {
    // (a plain note, not a 404: those can't be sent once the page streams)
    return (
      <div className="px-4 pt-10 md:mx-auto md:max-w-[400px]">
        <p className="text-[14px] text-heading">We couldn&apos;t find that shopper.</p>
        <Link href="/shoppers" className="mt-4 inline-flex h-10 items-center bg-accent px-4 text-[13px] font-semibold text-accent-text">
          See all shoppers
        </Link>
      </div>
    );
  }

  const shopper = real
    ? {
        handle: real.handle,
        name: real.name,
        city: real.city,
        photo: real.photo ?? undefined,
        bio: real.bio,
        worlds: real.worlds as World[],
      }
    : sample!;
  const isMe = real?.isMe ?? false;

  const recent = sample
    ? sample.recent.map((id) => SEARCH_ITEMS.find((i) => i.id === id)).filter((i) => i !== undefined)
    : [];

  const stats = real
    ? [
        { label: "Rating", value: real.rating !== null ? `★ ${real.rating.toFixed(1)} (${real.ratings})` : "New" },
        { label: "Finds", value: String(real.finds) },
        { label: "Replies", value: real.replyTime ?? "–" },
        { label: "Shopping since", value: real.since ? String(real.since) : "–" },
      ]
    : [
        { label: "Rating", value: `★ ${sample!.rating.toFixed(1)}` },
        { label: "Finds", value: String(sample!.finds) },
        { label: "Replies", value: sample!.replies },
        { label: "Shopping since", value: sample!.since },
      ];
  const worlds = shopper.worlds.map((id) => WORLDS.find((w) => w.id === id)?.label ?? id);

  return (
    <>
      {/* the shopper looking at their own page */}
      {isMe && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 bg-card px-3.5 py-2.5 text-card-text md:mt-6">
          <span className="text-[12.5px] font-semibold text-card-heading">This is how clients see you.</span>
          <Link href="/shopper/profile/edit" className="flex-none border border-card-accent px-3 py-1.5 text-[12px] font-semibold text-card-heading">
            Edit profile
          </Link>
        </div>
      )}
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_320px] md:gap-8 md:pt-8">
        <div>
          {/* who they are */}
          <header className="flex items-center gap-3 px-4 pt-4 md:pt-0">
            <ShopperAvatar shopper={shopper} size={64} className="bg-white text-cobalt" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-[18px] font-semibold text-heading">{shopper.name}</h1>
                {real && !real.vetted ? <NewBadge on="page" /> : <VettedBadge on="page" />}
              </div>
              <p className="text-[12px] text-text">Based in {shopper.city}</p>
            </div>
          </header>
          {shopper.bio && <p className="max-w-[60ch] whitespace-pre-line px-4 pt-3 text-[13px] text-text">{shopper.bio}</p>}

          {/* worlds */}
          <ul className="flex flex-wrap gap-1.5 px-4 pt-3">
            {worlds.map((w) => (
              <li key={w} className="border border-line px-3 py-1.5 text-[12px] font-medium text-heading">
                {w}
              </li>
            ))}
          </ul>

          {/* stats */}
          <dl className="mx-4 mt-4 grid grid-cols-2 gap-px bg-line md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="bg-bg px-3 py-2.5">
                <dt className="text-[11px] uppercase text-text">{s.label}</dt>
                <dd className="text-[13.5px] font-semibold text-heading">{s.value}</dd>
              </div>
            ))}
          </dl>

          {/* pieces sourced: the shopper's own photos */}
          {real && real.portfolio.length > 0 && (
            <section className="pt-6">
              <h2 className="font-display px-4 text-[16px] text-heading md:text-[18px]">Pieces sourced</h2>
              <div className="grid grid-cols-3 gap-1.5 px-4 pt-3">
                {real.portfolio.map((p) => (
                  <a key={p} href={p} target="_blank" rel="noopener noreferrer">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img src={p} alt="Piece sourced" className="aspect-square w-full object-cover" />
                  </a>
                ))}
              </div>
            </section>
          )}

          {/* recent finds */}
          {recent.length > 0 && (
          <section className="pt-6">
            <h2 className="font-display px-4 text-[16px] text-heading md:text-[18px]">Recent finds</h2>
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
              {recent.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
          )}
        </div>

        {/* how it works with this shopper */}
        <aside className="px-4 pt-6 md:pt-0">
          <div className="border border-line p-4">
            <h2 className="font-display text-[16px] text-heading">Shop with {shopper.name.split(" ")[0]}</h2>
            <ol className="mt-2 space-y-1.5 text-[12.5px] text-text">
              <li>1. Send a request with photos or a link.</li>
              <li>2. Get a quote, usually within a day.</li>
              <li>3. They source and authenticate it.</li>
              <li>4. It ships to you, tracked.</li>
            </ol>
            <Link
              href={`/request?shopper=${shopper.handle}`}
              className="mt-4 flex h-11 items-center justify-center gap-2 bg-accent text-[14px] font-semibold text-accent-text"
            >
              <QuestionMark size={16} /> Request from {shopper.name.split(" ")[0]}
            </Link>
          </div>
          <Link href="/shoppers" className="mt-3 inline-block text-[11.5px] text-text hover:underline">
            ← All shoppers
          </Link>
        </aside>
      </div>
    </>
  );
}
