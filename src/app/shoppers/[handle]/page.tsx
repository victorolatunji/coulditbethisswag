import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { AppShell } from "@/components/ui/AppShell";
import { ProductCard } from "@/components/ui/ProductCard";
import { initials, worldLabels } from "@/components/ui/ShopperCard";
import { SEARCH_ITEMS, SHOPPERS } from "@/lib/sample-data";

export function generateStaticParams() {
  return SHOPPERS.map((s) => ({ handle: s.handle }));
}

export async function generateMetadata({ params }: PageProps<"/shoppers/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const shopper = SHOPPERS.find((s) => s.handle === handle);
  return { title: shopper ? `${shopper.name}, shopper` : "Shopper" };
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
async function ShopperDetail({ params }: { params: PageProps<"/shoppers/[handle]">["params"] }) {
  const { handle } = await params;
  const shopper = SHOPPERS.find((s) => s.handle === handle);
  if (!shopper) notFound();

  const recent = shopper.recent
    .map((id) => SEARCH_ITEMS.find((i) => i.id === id))
    .filter((i) => i !== undefined);

  const stats = [
    { label: "Rating", value: `★ ${shopper.rating.toFixed(1)}` },
    { label: "Finds", value: String(shopper.finds) },
    { label: "Replies", value: shopper.replies },
    { label: "Shopping since", value: shopper.since },
  ];

  return (
    <>
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_320px] md:gap-8 md:pt-8">
        <div>
          {/* who they are */}
          <header className="flex items-center gap-3 px-4 pt-4 md:pt-0">
            <span className="grid size-16 flex-none place-items-center rounded-full bg-white text-[18px] font-bold text-cobalt">
              {initials(shopper.name)}
            </span>
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-[18px] font-semibold text-heading">{shopper.name}</h1>
                <span className="bg-white px-1.5 py-0.5 text-[10px] font-bold uppercase text-cobalt">Vetted</span>
              </div>
              <p className="text-[12px] text-text">Based in {shopper.city}</p>
            </div>
          </header>
          <p className="max-w-[60ch] px-4 pt-3 text-[13px] text-text">{shopper.bio}</p>

          {/* worlds */}
          <ul className="flex flex-wrap gap-1.5 px-4 pt-3">
            {worldLabels(shopper).map((w) => (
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

          {/* recent finds */}
          <section className="pt-6">
            <h2 className="font-display px-4 text-[16px] text-heading md:text-[18px]">Recent finds</h2>
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
              {recent.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>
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
