import Link from "next/link";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";
import { AppShell } from "@/components/ui/AppShell";
import { ProductCard } from "@/components/ui/ProductCard";
import { ProductArt } from "@/components/ui/ProductArt";
import { ShopperCard } from "@/components/ui/ShopperCard";
import { CATEGORIES, FEATURED, HEAT_CHART, SHOPPERS } from "@/lib/sample-data";

export default function Home() {
  return (
    <AppShell>
      {/* phone top bar (desktop uses TopNav instead) */}
      <header className="flex items-center justify-between px-4 pb-1.5 pt-3 md:hidden">
        <WordmarkHorizontal width={160} />
        <Link
          href="/me"
          aria-label="Your profile"
          className="grid size-8 place-items-center rounded-full bg-surface text-[11px] font-bold text-surface-text"
        >
          ME
        </Link>
      </header>

      {/* desktop: main column + Heat Chart side column. Phone: one column. */}
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_260px] md:gap-6 md:pt-6 lg:grid-cols-[minmax(0,1fr)_320px] lg:gap-8">
        <div>
          {/* category pills */}
          <div className="no-scrollbar flex gap-1.5 overflow-x-auto px-4 pt-1.5">
            {CATEGORIES.map((c, i) => (
              <button
                key={c}
                type="button"
                aria-pressed={i === 0}
                className={
                  i === 0
                    ? "h-8 flex-none bg-accent px-3.5 text-[12px] font-bold text-accent-text"
                    : "h-8 flex-none border border-line px-3.5 text-[12px] font-medium text-text"
                }
              >
                {c}
              </button>
            ))}
          </div>

          {/* greeting */}
          <p className="px-4 pt-3 text-[14px] font-medium text-heading md:pt-5">
            Hey there
            <span className="block text-[12px] font-normal text-text">Here is what is moving today.</span>
          </p>

          {/* active request */}
          <Link
            href="/orders"
            className="mx-4 mt-3 flex items-center gap-2.5 bg-card p-2.5 text-card-text md:max-w-[460px]"
          >
            <span className="grid size-10 flex-none place-items-center bg-plate">
              <ProductArt kind="shoe" width={36} />
            </span>
            <span>
              <b className="block text-[12.5px]">Jordan 4 &quot;Black Cat&quot;</b>
              <small className="text-[11px] text-card-muted">Quote ready · tap to review</small>
            </span>
            <span className="ml-auto font-bold text-card-heading" aria-hidden="true">›</span>
          </Link>

          {/* On the radar: swipe rail on phone, grid from tablet up */}
          <section className="pt-4 md:pt-6">
            <div className="flex items-baseline justify-between px-4">
              <h2 className="font-display text-[16px] text-heading md:text-[18px]">On the radar</h2>
              <span className="text-[11.5px] opacity-75">See all</span>
            </div>
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
              {FEATURED.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>

          {/* vetted shoppers */}
          <section className="pt-5 md:pt-6">
            <div className="flex items-baseline justify-between px-4">
              <h2 className="font-display text-[16px] text-heading md:text-[18px]">Vetted shoppers</h2>
              <Link href="/shoppers" className="text-[11.5px] opacity-75 hover:opacity-100">
                Meet them
              </Link>
            </div>
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
              {SHOPPERS.map((s) => (
                <ShopperCard key={s.handle} shopper={s} />
              ))}
            </div>
          </section>
        </div>

        {/* Heat Chart: list on phone, outlined side card on desktop */}
        <aside className="pt-4 md:mx-4 md:mt-1.5 md:self-start md:border md:border-line md:pb-3 md:pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-x-3 px-4">
            <h2 className="font-display text-[16px] text-heading md:text-[18px]">Heat Chart</h2>
            <span className="text-[11.5px] opacity-75">Sneakers · this week</span>
          </div>
          <ol className="pt-1">
            {HEAT_CHART.map((row) => (
              <li key={row.rank} className="flex items-center gap-2.5 px-4 py-1.5">
                <span className="font-display w-5 text-[18px] leading-none text-heading">{row.rank}</span>
                <span className="text-[12.5px] font-semibold leading-tight text-heading">
                  {row.name}
                  <i className="block text-[11px] font-normal not-italic text-text">{row.note}</i>
                </span>
              </li>
            ))}
          </ol>
        </aside>
      </div>
    </AppShell>
  );
}
