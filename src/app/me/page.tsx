import type { Metadata } from "next";
import Link from "next/link";
import { cache, Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { ProductCard } from "@/components/ui/ProductCard";
import { MY_REQUESTS, PROFILE, WISHLIST, worldsFor } from "@/lib/sample-data";
import { createClient } from "@/lib/supabase/server";
import { NotificationToggles } from "./NotificationToggles";
import { SignOutButton } from "./SignOutButton";

// Who's signed in: their account email and profile, or nothing.
// (cache: asked once per page load, however many parts need it)
const getMe = cache(async () => {
  const supabase = await createClient();
  const { data } = await supabase.auth.getClaims();
  const claims = data?.claims;
  if (!claims) return null;
  const { data: profile } = await supabase
    .from("profiles")
    .select("display_name, handle, city, role, created_at")
    .eq("id", claims.sub)
    .maybeSingle();
  return { email: (claims.email as string | undefined) ?? "", profile };
});

// The name line at the top of Profile: your real name and email when
// signed in, a Sign in button when not.
async function Who() {
  const me = await getMe();
  if (!me) {
    return (
      <>
        {/* signed out: a plain person icon */}
        <span className="grid size-14 flex-none place-items-center rounded-full bg-card-accent text-card-accent-text">
          <svg width="26" height="26" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" />
          </svg>
        </span>
        <div className="min-w-0">
          <h1 className="text-[16px] font-semibold text-card-heading">Welcome to SWAG?</h1>
          <p className="text-[12px] text-card-muted">Sign in to request pieces and follow your orders.</p>
        </div>
        <Link
          href="/login"
          className="ml-auto inline-flex h-8 flex-none items-center bg-card-accent px-3.5 text-[12px] font-semibold text-card-accent-text"
        >
          Sign in
        </Link>
      </>
    );
  }
  const name = me.profile?.display_name || me.email.split("@")[0];
  const initials = name
    .split(" ")
    .map((p: string) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const since = me.profile?.created_at ? new Date(me.profile.created_at).getFullYear() : null;
  return (
    <>
      <span className="grid size-14 flex-none place-items-center rounded-full bg-card-accent text-[16px] font-bold text-card-accent-text">
        {initials}
      </span>
      <div className="min-w-0">
        <h1 className="truncate text-[16px] font-semibold text-card-heading">
          {name}
          {me.profile?.role === "admin" && (
            <span className="ml-2 bg-card-accent px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase text-card-accent-text">Admin</span>
          )}
        </h1>
        <p className="truncate text-[12px] text-card-muted">
          {[me.email, me.profile?.city, since && `since ${since}`].filter(Boolean).join(" · ")}
        </p>
      </div>
      <button type="button" className="ml-auto h-8 flex-none border border-card-muted/30 px-3.5 text-[12px] font-medium">
        Edit
      </button>
    </>
  );
}

// Sign out when signed in; nothing when signed out (the top card has Sign in).
async function SignOut() {
  const me = await getMe();
  return me ? <SignOutButton /> : null;
}

export const metadata: Metadata = { title: "Profile" };

// A plain white square card with a small heading above it.
function Card({ title, children, className = "" }: { title?: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={`px-4 pt-6 ${className}`}>
      {title && <h2 className="pb-2 font-display text-[15px] text-heading md:text-[17px]">{title}</h2>}
      <div className="overflow-hidden bg-card text-card-text">{children}</div>
    </section>
  );
}

// One line in a card: label on the left, value (and maybe a tag) on the right.
function Row({ label, value, tag, href }: { label: string; value?: string; tag?: string; href?: string }) {
  const inner = (
    <>
      <span className="text-[13px] font-medium">{label}</span>
      <span className="flex items-center gap-2 text-right text-[12px] text-card-muted">
        {value}
        {tag && <span className="bg-card-accent px-2 py-0.5 text-[10px] font-bold uppercase text-card-accent-text">{tag}</span>}
        {href && <span aria-hidden="true" className="text-card-heading">›</span>}
      </span>
    </>
  );
  const cls = "flex items-center justify-between gap-3 border-t border-card-muted/15 px-4 py-3 first:border-t-0";
  return href ? (
    <Link href={href} className={cls}>
      {inner}
    </Link>
  ) : (
    <div className={cls}>{inner}</div>
  );
}

// Profile: everything about you, as white square cards and grids. Help, policies and contact
// live in the ☰ menu, so they aren't repeated here.
// Your name, email and sign-out are real; the rest is sample data for now.
export default function Page() {
  const favWorlds = worldsFor(PROFILE.worlds).slice(0, PROFILE.worlds.length);

  return (
    <AppShell>
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_340px] md:gap-2 md:pt-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div>
          {/* who you are */}
          <section className="px-4 pt-3">
            <div className="bg-card p-4 text-card-text">
              <div className="flex min-h-14 items-center gap-3">
                <Suspense fallback={<span className="size-14 flex-none rounded-full bg-card-muted/15" />}>
                  <Who />
                </Suspense>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[
                  { label: "Requests", value: MY_REQUESTS.length },
                  { label: "Wishlist", value: WISHLIST.length },
                  { label: "Saved", value: PROFILE.savedSearches.length },
                ].map((s) => (
                  <div key={s.label} className="bg-surface py-2 text-surface-text">
                    <dd className="font-display text-[20px] leading-tight">{s.value}</dd>
                    <dt className="text-[10.5px] uppercase text-surface-muted">{s.label}</dt>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* wishlist */}
          <section className="pt-6">
            <h2 className="px-4 pb-2 font-display text-[15px] text-heading md:text-[17px]">Wishlist</h2>
            <div className="no-scrollbar flex gap-2.5 overflow-x-auto px-4 md:grid md:grid-cols-2 md:gap-3 md:overflow-visible lg:grid-cols-4">
              {WISHLIST.map((p) => (
                <ProductCard key={p.id} product={p} />
              ))}
            </div>
          </section>

          {/* requests */}
          <Card title="My requests">
            {MY_REQUESTS.map((r) => (
              <Row key={r.id} label={r.name} value={r.state} href="/orders" />
            ))}
          </Card>

          {/* style */}
          <Card title="My style">
            <div className="grid grid-cols-2">
              {PROFILE.sizes.map((s, i) => (
                <div key={s.label} className={`px-4 py-2.5 ${i % 2 ? "border-l border-card-muted/15" : ""} ${i > 1 ? "border-t border-card-muted/15" : ""}`}>
                  <p className="text-[10.5px] uppercase text-card-muted">{s.label}</p>
                  <p className="text-[13px] font-semibold">{s.value}</p>
                </div>
              ))}
            </div>
            <div className="border-t border-card-muted/15 px-4 py-3">
              <p className="pb-1.5 text-[10.5px] uppercase text-card-muted">Worlds</p>
              <ul className="flex flex-wrap gap-1.5">
                {favWorlds.map((w) => (
                  <li key={w.id} className="bg-surface px-3 py-1 text-[12px] font-medium text-surface-text">
                    {w.label}
                  </li>
                ))}
              </ul>
            </div>
            <div className="border-t border-card-muted/15 px-4 py-3">
              <p className="pb-1 text-[10.5px] uppercase text-card-muted">Saved searches</p>
              {PROFILE.savedSearches.map((s) => (
                <Link key={s} href={`/search?q=${encodeURIComponent(s)}`} className="flex justify-between py-1.5 text-[13px]">
                  {s}
                  <span aria-hidden="true" className="text-card-heading">›</span>
                </Link>
              ))}
            </div>
          </Card>
        </div>

        <aside>
          <Card title="Account">
            <div className="grid grid-cols-2 gap-px bg-card-muted/15">
              {[
                { label: "Delivery addresses", value: "Added at checkout" },
                { label: "Payment methods", value: "Card, Apple Pay" },
                { label: "Crypto payments", tag: "Coming soon" },
                { label: "Currency", value: "USD" },
                { label: "Email and password", value: "Set at sign-in" },
                { label: "Language", value: "English" },
              ].map((t) => (
                <div key={t.label} className="bg-card px-3.5 py-3">
                  <p className="text-[10.5px] uppercase text-card-muted">{t.label}</p>
                  {t.value && <p className="pt-0.5 text-[13px] font-semibold">{t.value}</p>}
                  {t.tag && (
                    <span className="mt-1 inline-block bg-card-accent px-1.5 py-0.5 text-[10px] font-bold uppercase text-card-accent-text">{t.tag}</span>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <Card title="Notifications">
            <NotificationToggles />
          </Card>

          <section className="px-4 pt-6">
            <Suspense fallback={<div className="h-11" />}>
              <SignOut />
            </Suspense>
            <p className="pt-3 text-center text-[11px] text-text/70">Version 0.1, preview</p>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
