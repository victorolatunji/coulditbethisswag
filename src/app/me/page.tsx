import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { ProductRail } from "@/components/ui/ProductCard";
import { DEFAULT_CURRENCY, WORLDS } from "@/lib/catalog";
import { getMyRequestedItemIds, getMySearches, getMyWishlist, getMyWishlistToken } from "@/lib/items-server";
import { getMyProfile, getNotifySettings, SIZE_FIELDS } from "@/lib/profile";
import { getMyRequests } from "@/lib/requests";
import { AddToHomeRow } from "@/components/ui/AddToHome";
import { AllowAlerts } from "@/components/ui/AllowAlerts";
import { MessageTeam } from "@/components/support/MessageTeam";
import { YourCases } from "@/components/cases/YourCases";
import { StrikesCard } from "@/components/profile/StrikesCard";
import { SavedSearches } from "./SavedSearches";
import { ShareWishlist } from "./ShareWishlist";
import { NotificationToggles } from "./NotificationToggles";
import { SignOutButton } from "./SignOutButton";

// Who's signed in: their profile, or nothing (asked once per page load).
const getMe = getMyProfile;

// The name line at the top of Profile: your real name and email when
// signed in, a Sign in button when not.
async function Who() {
  const me = await getMe();
  if (!me) {
    return (
      <>
        {/* signed out: a plain person icon */}
        <span className="grid size-12 flex-none place-items-center rounded-full bg-card-accent text-card-accent-text">
          <svg width="20" height="20" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
            <circle cx="12" cy="8" r="4" />
            <path d="M4 21c0-4.4 3.6-7 8-7s8 2.6 8 7z" />
          </svg>
        </span>
        <div className="min-w-0">
          <h1 className="text-[13px] font-semibold text-card-heading">Welcome</h1>
          <p className="text-[11px] text-card-muted">Sign in to request and track orders.</p>
        </div>
        <Link
          href="/login"
          className="ml-auto inline-flex h-7 flex-none items-center bg-card-accent px-3 text-[11px] font-semibold text-card-accent-text"
        >
          Sign in
        </Link>
      </>
    );
  }
  const name = me.name || "Add your name"; // none given at sign-up
  const initials = (me.name || me.email)
    .split(" ")
    .map((p: string) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();
  const since = me.since;
  return (
    <>
      <span className="grid size-12 flex-none place-items-center overflow-hidden rounded-full bg-card-accent text-[13px] font-bold text-card-accent-text">
        {me.photo ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={me.photo} alt="" className="size-full object-cover" />
        ) : (
          initials
        )}
      </span>
      <div className="min-w-0">
        <h1 className="text-[13px] font-semibold text-card-heading [overflow-wrap:anywhere]">
          {name}
          {me.role === "admin" && (
            <span className="ml-2 bg-card-accent px-1.5 py-0.5 align-middle text-[10px] font-bold uppercase text-card-accent-text">Admin</span>
          )}
        </h1>
        {/* all of it, never cut off: a long email or city goes onto another line */}
        {me.email && <p className="text-[11px] text-card-muted [overflow-wrap:anywhere]">{me.email}</p>}
        <p className="text-[11px] text-card-muted [overflow-wrap:anywhere]">{[me.city, since && `since\u00a0${since}`].filter(Boolean).join(" · ")}</p>
      </div>
      <Link href="/me/edit" className="ml-auto inline-flex h-7 flex-none items-center border border-card-accent px-3 text-[11px] font-semibold text-card-heading">
        Edit
      </Link>
    </>
  );
}

// how many requests you've made
async function RequestCount() {
  const requests = await getMyRequests();
  return <>{requests?.length ?? 0}</>;
}

async function WishlistCount() {
  return <>{(await getMyWishlist()).length}</>;
}

async function SearchCount() {
  return <>{(await getMySearches()).length}</>;
}

// pieces you saved with the heart
async function Wishlist() {
  const [items, requested] = await Promise.all([getMyWishlist(), getMyRequestedItemIds()]);
  return items.length ? <ProductRail items={items} requested={requested} /> : <p className="mx-4 text-[11px] text-text">No saved pieces yet.</p>;
}

// the Share button: only with something to share, or a link still to stop
async function Share() {
  const [items, token] = await Promise.all([getMyWishlist(), getMyWishlistToken()]);
  return items.length || token ? <ShareWishlist token={token} empty={!items.length} /> : null;
}

const STATE: Record<string, string> = {
  review: "In review",
  declined: "Not approved",
  open: "Waiting for quotes",
  quoted: "Quotes in",
  accepted: "In progress",
  cancelled: "Cancelled",
  closed: "Closed",
};

// your 5 newest requests
async function MyRequestRows() {
  const requests = await getMyRequests();
  if (requests === null) return <Row label="Sign in to see your requests" href="/login?next=/me" />;
  if (!requests.length) return <Row label="No requests yet" value="Request a piece" href="/request" />;
  return (
    <>
      {requests.slice(0, 5).map((r) => (
        <Row
          key={r.id}
          label={r.title}
          value={r.deal && r.deal.status !== "active" ? (r.deal.status === "completed" ? "Finished" : "Cancelled") : STATE[r.status]}
          href="/orders"
        />
      ))}
    </>
  );
}

async function Currency() {
  const me = await getMe();
  return <>{me?.currency ?? DEFAULT_CURRENCY}</>;
}

// sizes, worlds and saved searches (only once you're signed in)
async function MyStyle() {
  const [me, searches] = await Promise.all([getMe(), getMySearches()]);
  if (!me) return null;
  const sizes = SIZE_FIELDS.map((f) => ({ label: f.label, value: me.sizes[f.id] || "–" }));
  const worlds = WORLDS.filter((w) => me.worlds.includes(w.id));
  return (
    <Card title="My style">
      <div className="grid grid-cols-2">
        {sizes.map((s, i) => (
          <div key={s.label} className={`px-4 py-2.5 ${i % 2 ? "border-l border-card-muted/15" : ""} ${i > 1 ? "border-t border-card-muted/15" : ""}`}>
            <p className="text-[10px] uppercase text-card-muted">{s.label}</p>
            <p className="text-[11px] font-semibold">{s.value}</p>
          </div>
        ))}
      </div>
      <div className="border-t border-card-muted/15 px-4 py-3">
        <p className="pb-1.5 text-[10px] uppercase text-card-muted">Worlds</p>
        {worlds.length ? (
          <ul className="flex flex-wrap gap-1.5">
            {worlds.map((w) => (
              <li key={w.id}>
                <Link href={`/worlds/${w.id}`} className="block bg-surface px-3 py-1 text-[11px] font-medium text-surface-text">
                  {w.label}
                </Link>
              </li>
            ))}
          </ul>
        ) : (
          <Link href="/me/edit" className="text-[11px] font-semibold text-card-heading underline underline-offset-2">
            Pick the worlds you&apos;re into
          </Link>
        )}
      </div>
      <div className="border-t border-card-muted/15 px-4 py-3">
        <p className="pb-1 text-[10px] uppercase text-card-muted">Saved searches</p>
        <SavedSearches searches={searches} />
      </div>
    </Card>
  );
}

async function Toggles() {
  const [me, settings] = await Promise.all([getMe(), getNotifySettings()]);
  return <NotificationToggles key={me?.id ?? "guest"} side="client" settings={settings} />;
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
      {title && <h2 className="pb-2 font-display text-[13px] text-heading md:text-[13px]">{title}</h2>}
      <div className="overflow-hidden bg-card text-card-text">{children}</div>
    </section>
  );
}

// One line in a card: label on the left, value (and maybe a tag) on the right.
function Row({ label, value, tag, href }: { label: string; value?: string; tag?: string; href?: string }) {
  const inner = (
    <>
      <span className="min-w-0 text-[11px] font-medium [overflow-wrap:anywhere]">{label}</span>
      <span className="flex flex-none items-center gap-2 text-right text-[11px] text-card-muted">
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
export default function Page() {
  return (
    <AppShell>
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_340px] md:gap-2 md:pt-4 lg:grid-cols-[minmax(0,1fr)_380px]">
        <div>
          {/* who you are */}
          {/* a strike to look at comes first */}
          <Suspense fallback={null}>
            <StrikesCard side="client" top className="mx-4 mt-3" />
          </Suspense>
          <section className="px-4 pt-3">
            <div className="bg-card p-4 text-card-text">
              <div className="flex min-h-12 items-center gap-3">
                <Suspense fallback={<span className="size-12 flex-none rounded-full bg-card-muted/15" />}>
                  <Who />
                </Suspense>
              </div>
              <dl className="mt-4 grid grid-cols-3 gap-2 text-center">
                {[
                  { label: "Requests", value: <Suspense fallback="–"><RequestCount /></Suspense> },
                  { label: "Wishlist", value: <Suspense fallback="–"><WishlistCount /></Suspense> },
                  { label: "Saved", value: <Suspense fallback="–"><SearchCount /></Suspense> },
                ].map((s) => (
                  <div key={s.label} className="bg-surface py-2 text-surface-text">
                    <dd className="font-display text-[14px] leading-tight">{s.value}</dd>
                    <dt className="text-[10px] uppercase text-surface-muted">{s.label}</dt>
                  </div>
                ))}
              </dl>
            </div>
          </section>

          {/* strikes, only if there are any */}
          <Suspense fallback={null}>
            <StrikesCard side="client" className="mx-4 mt-3" />
          </Suspense>

          {/* wishlist */}
          <section className="pt-6">
            <div className="flex min-h-7 items-center justify-between gap-3 px-4 pb-1">
              <h2 className="font-display text-[13px] text-heading md:text-[13px]">Wishlist</h2>
              <Suspense fallback={null}>
                <Share />
              </Suspense>
            </div>
            <Suspense fallback={<div className="h-24" />}>
              <Wishlist />
            </Suspense>
          </section>

          {/* requests */}
          <Card title="My requests">
            <Suspense fallback={<div className="h-24" />}>
              <MyRequestRows />
            </Suspense>
          </Card>

          {/* style */}
          <Suspense fallback={null}>
            <MyStyle />
          </Suspense>
        </div>

        <aside>
          <Card title="Account">
            <div className="grid grid-cols-2 gap-px bg-card-muted/15">
              {[
                { label: "Delivery addresses", value: "Added at checkout" },
                { label: "Payment methods", value: "Card, Apple Pay" },
                { label: "Crypto payments", tag: "Coming soon" },
                { label: "Currency", value: <Suspense fallback="–"><Currency /></Suspense> },
                { label: "Email and password", value: "Set at sign-in" },
                { label: "Language", value: "English" },
              ].map((t) => (
                <div key={t.label} className="bg-card px-3.5 py-3">
                  <p className="text-[10px] uppercase text-card-muted">{t.label}</p>
                  {t.value && <p className="pt-0.5 text-[11px] font-semibold">{t.value}</p>}
                  {t.tag && (
                    <span className="mt-1 inline-block bg-card-accent px-1.5 py-0.5 text-[10px] font-bold uppercase text-card-accent-text">{t.tag}</span>
                  )}
                </div>
              ))}
            </div>
          </Card>

          <div className="px-4 pt-6">
            <Suspense fallback={null}>
              <YourCases side="client" className="mb-2" />
            </Suspense>
            <MessageTeam side="client" />
          </div>

          <Card title="Notifications">
            <AllowAlerts side="client" onCard />
            <Suspense fallback={<div className="h-[164px]" />}>
              <Toggles />
            </Suspense>
          </Card>

          <div className="px-4 pt-6 empty:hidden">
            <AddToHomeRow side="client" onCard />
          </div>

          <section className="px-4 pt-6">
            <Suspense fallback={<div className="h-9" />}>
              <SignOut />
            </Suspense>
            <p className="pt-3 text-center text-[10px] text-text/70">Version 0.1, preview</p>
          </section>
        </aside>
      </div>
    </AppShell>
  );
}
