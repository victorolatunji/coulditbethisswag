import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { ProductCard } from "@/components/ui/ProductCard";
import { MY_REQUESTS, PROFILE, WISHLIST, worldsFor } from "@/lib/sample-data";

export const metadata: Metadata = { title: "Me" };

function SectionHead({ title, action, href }: { title: string; action?: string; href?: string }) {
  return (
    <div className="flex items-baseline justify-between px-4">
      <h2 className="font-display text-[16px] text-heading md:text-[18px]">{title}</h2>
      {action && href && (
        <Link href={href} className="text-[11.5px] opacity-75 hover:opacity-100">
          {action}
        </Link>
      )}
    </div>
  );
}

// Client profile: wishlist, requests, sizes, favourite worlds, saved searches.
// Sample data for now; sign-in and real data come with Supabase.
export default function Page() {
  const initials = PROFILE.name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const favWorlds = worldsFor(PROFILE.worlds).slice(0, PROFILE.worlds.length);

  return (
    <AppShell>
      {/* who you are */}
      <header className="flex items-center gap-3 px-4 pt-4 md:pt-8">
        <span className="grid size-14 flex-none place-items-center rounded-full bg-surface text-[16px] font-bold text-surface-text">
          {initials}
        </span>
        <div className="min-w-0">
          <h1 className="text-[16px] font-semibold text-heading">{PROFILE.name}</h1>
          <p className="text-[12px] text-text">
            {PROFILE.handle} · {PROFILE.city} · since {PROFILE.memberSince}
          </p>
        </div>
        <button
          type="button"
          className="ml-auto h-8 flex-none border border-line px-3 text-[12px] font-medium text-heading"
        >
          Edit
        </button>
      </header>

      {/* quick counts */}
      <dl className="mx-4 mt-4 grid grid-cols-3 border border-line text-center md:max-w-[460px]">
        {[
          { label: "Requests", value: MY_REQUESTS.length },
          { label: "Wishlist", value: WISHLIST.length },
          { label: "Saved", value: PROFILE.savedSearches.length },
        ].map((s, i) => (
          <div key={s.label} className={`py-2.5 ${i > 0 ? "border-l border-line" : ""}`}>
            <dt className="text-[11px] uppercase text-text">{s.label}</dt>
            <dd className="font-display text-[20px] leading-tight text-heading">{s.value}</dd>
          </div>
        ))}
      </dl>

      <div className="md:grid md:grid-cols-[minmax(0,1fr)_300px] md:gap-6 lg:grid-cols-[minmax(0,1fr)_340px] lg:gap-8">
        <div>
          {/* wishlist */}
          <section className="pt-6">
            <SectionHead title="Wishlist" action="Find more" href="/search" />
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 pt-3 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
              {WISHLIST.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>

          {/* requests */}
          <section className="pt-6">
            <SectionHead title="My requests" action="All orders" href="/orders" />
            <ul className="mx-4 mt-2 border-t border-line">
              {MY_REQUESTS.map((r) => (
                <li key={r.id} className="flex items-center justify-between gap-3 border-b border-line py-2.5">
                  <span className="text-[12.5px] font-semibold text-heading">{r.name}</span>
                  <span className="flex-none bg-surface px-2 py-0.5 text-[11px] font-bold text-surface-text">
                    {r.state}
                  </span>
                </li>
              ))}
            </ul>
            <Link
              href="/request"
              className="mx-4 mt-3 inline-flex h-10 items-center bg-accent px-4 text-[13px] font-semibold text-accent-text"
            >
              New request
            </Link>
          </section>
        </div>

        <aside className="md:pt-6">
          {/* sizes */}
          <section className="pt-6 md:pt-0">
            <SectionHead title="My sizes" />
            <dl className="mx-4 mt-2 grid grid-cols-2 gap-px bg-line">
              {PROFILE.sizes.map((s) => (
                <div key={s.label} className="bg-bg px-3 py-2">
                  <dt className="text-[11px] uppercase text-text">{s.label}</dt>
                  <dd className="text-[13px] font-semibold text-heading">{s.value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* favourite worlds */}
          <section className="pt-6">
            <SectionHead title="My worlds" />
            <ul className="flex flex-wrap gap-1.5 px-4 pt-2">
              {favWorlds.map((w) => (
                <li key={w.id} className="border border-line px-3 py-1.5 text-[12px] font-medium text-heading">
                  {w.label}
                </li>
              ))}
            </ul>
          </section>

          {/* saved searches */}
          <section className="pt-6">
            <SectionHead title="Saved searches" />
            <ul className="mx-4 mt-2 border-t border-line">
              {PROFILE.savedSearches.map((s) => (
                <li key={s} className="border-b border-line">
                  <Link
                    href={`/search?q=${encodeURIComponent(s)}`}
                    className="flex items-center justify-between py-2.5 text-[12.5px] text-heading"
                  >
                    {s}
                    <span aria-hidden="true">›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
