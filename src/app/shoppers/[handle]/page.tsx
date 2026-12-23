import type { Metadata } from "next";
import { PhotoViewer } from "@/components/ui/PhotoViewer";
import Link from "next/link";
import { NewBadge, VettedBadge } from "@/components/ui/VettedBadge";
import { Suspense } from "react";
import { QuestionMark } from "@/components/brand/Wordmark";
import { AppShell } from "@/components/ui/AppShell";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
import { getPublicShopper } from "@/lib/requests";
import { worldLabel } from "@/lib/catalog";

export async function generateMetadata({
  params,
}: PageProps<"/shoppers/[handle]">): Promise<Metadata> {
  const { handle } = await params;
  const shopper = await getPublicShopper(handle);
  return shopper
    ? {
        title: `${shopper.name}, shopper in ${shopper.city}`,
        description: `Request a piece from ${shopper.name}, a personal shopper in ${shopper.city}.`,
      }
    : { title: "Shopper" };
}

// Public shopper profile: who they are, what they shop, what they've found.
export default function Page({ params }: PageProps<"/shoppers/[handle]">) {
  return (
    <Suspense
      fallback={
        <AppShell>
          <div className="mx-4 mt-6 h-[60dvh] bg-white/5" />
        </AppShell>
      }
    >
      <ShopperDetail params={params} />
    </Suspense>
  );
}

// Reads the URL, so it streams in behind Suspense (keeps navigation instant).
async function ShopperDetail({
  params,
}: {
  params: PageProps<"/shoppers/[handle]">["params"];
}) {
  const { handle } = await params;
  const shopper = await getPublicShopper(handle);
  if (!shopper) {
    // (a plain note, not a 404: those can't be sent once the page streams)
    return (
      <AppShell>
        <div className="px-4 pt-10 md:mx-auto md:max-w-[400px]">
          <p className="text-[13px] text-heading">
            We couldn&apos;t find that shopper.
          </p>
          <Link
            href="/shoppers"
            className="mt-4 inline-flex h-9 items-center bg-accent px-4 text-[12px] font-semibold text-accent-text"
          >
            See all shoppers
          </Link>
        </div>
      </AppShell>
    );
  }

  const stats = [
    {
      label: "Rating",
      value:
        shopper.rating !== null
          ? `★ ${shopper.rating.toFixed(1)} (${shopper.ratings})`
          : "New",
    },
    { label: "Finds", value: String(shopper.finds) },
    { label: "Replies", value: shopper.replyTime ?? "–" },
    {
      label: "Shopping since",
      value: shopper.since ? String(shopper.since) : "–",
    },
  ];

  // a shopper looking at their own page stays on the shopper side: same
  // page clients see, but no "request from" box and no list of other shoppers
  return (
    <AppShell shopper={shopper.isMe}>
      {/* the shopper looking at their own page */}
      {shopper.isMe && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 bg-card px-3.5 py-2.5 text-card-text md:mt-6">
          <span className="text-[12px] font-semibold text-card-heading">
            This is how clients see you.
          </span>
          <Link
            href="/shopper/profile/edit"
            className="flex-none border border-card-accent px-3 py-1.5 text-[11px] font-semibold text-card-heading"
          >
            Edit profile
          </Link>
        </div>
      )}
      <div className="md:grid md:grid-cols-[minmax(0,1fr)_320px] md:gap-8 md:pt-8">
        <div>
          {/* who they are */}
          <header className="flex items-center gap-3 px-4 pt-4 md:pt-0">
            <ShopperAvatar
              shopper={shopper}
              size={48}
              className="bg-white text-cobalt"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <h1 className="text-[16px] font-semibold text-heading">
                  {shopper.name}
                </h1>
                {shopper.vetted ? (
                  <VettedBadge on="page" />
                ) : (
                  <NewBadge on="page" />
                )}
              </div>
              <p className="text-[11px] text-text">Based in {shopper.city}</p>
            </div>
          </header>
          {shopper.bio && (
            <p className="max-w-[60ch] whitespace-pre-line px-4 pt-3 text-[12px] text-text">
              {shopper.bio}
            </p>
          )}

          {/* worlds */}
          <ul className="flex flex-wrap gap-1.5 px-4 pt-3">
            {shopper.worlds.map((w) => (
              <li key={w}>
                <Link
                  href={`/worlds/${w}`}
                  className="block border border-line px-3 py-1.5 text-[11px] font-medium text-heading hover:border-heading"
                >
                  {worldLabel(w)}
                </Link>
              </li>
            ))}
          </ul>

          {/* stats */}
          <dl className="mx-4 mt-4 grid grid-cols-2 gap-px bg-line md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="bg-bg px-3 py-2.5">
                <dt className="text-[10px] uppercase text-text">{s.label}</dt>
                <dd className="text-[12px] font-semibold text-heading">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>

          {/* pieces sourced: the shopper's own photos */}
          {shopper.portfolio.length > 0 && (
            <section className="pt-6">
              <h2 className="font-display px-4 text-[14px] text-heading md:text-[16px]">
                Pieces sourced
              </h2>
              <PhotoViewer
                photos={shopper.portfolio}
                alt="Piece sourced"
                className="grid grid-cols-4 gap-1.5 px-4 md:grid-cols-5 pt-3"
              />
            </section>
          )}
        </div>

        {/* how it works with this shopper (not on your own page) */}
        {shopper.isMe ? (
          <aside className="px-4 pt-6 md:pt-0">
            <Link
              href="/shopper/profile"
              className="text-[11px] text-text hover:underline"
            >
              ← Back to my profile
            </Link>
          </aside>
        ) : (
          <aside className="px-4 pt-6 md:pt-0">
            <div className="border border-line p-4">
              <h2 className="font-display text-[14px] text-heading">
                Shop with {shopper.name}
              </h2>
              <ol className="mt-2 space-y-1.5 text-[12px] text-text">
                <li>1. Send a request with photos or a link.</li>
                <li>2. Get a quote, usually within a day.</li>
                <li>3. They source and authenticate it.</li>
                <li>4. It ships to you, tracked.</li>
              </ol>
              <Link
                href={`/request?shopper=${shopper.handle}`}
                className="mt-4 flex h-9 items-center justify-center gap-2 bg-accent text-[13px] font-semibold text-accent-text"
              >
                <QuestionMark size={13} /> Request from {shopper.name}
              </Link>
            </div>
            <Link
              href="/shoppers"
              className="mt-3 inline-block text-[11px] text-text hover:underline"
            >
              ← All shoppers
            </Link>
          </aside>
        )}
      </div>
    </AppShell>
  );
}
