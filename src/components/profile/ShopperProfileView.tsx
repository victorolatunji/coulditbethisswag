import Link from "next/link";
import { QuestionMark } from "@/components/brand/Wordmark";
import { AppShell } from "@/components/ui/AppShell";
import { PhotoViewer } from "@/components/ui/PhotoViewer";
import { ShopperAvatar } from "@/components/ui/ShopperCard";
import { NewBadge, VettedBadge } from "@/components/ui/VettedBadge";
import { worldLabel } from "@/lib/catalog";
import { getPublicShopper, getShopperReviews } from "@/lib/requests";
import { ShopperReviews } from "./ShopperReviews";

// A shopper's public profile. Two ways in, one per side:
// - /shoppers/[handle], in the main app: what clients see.
// - /shopper/profile/public (`preview`): the shopper's own page on the
//   shopper side, with the shopper menus and no links into the main app.
export async function ShopperProfileView({ handle, preview = false }: { handle: string; preview?: boolean }) {
  const shopper = await getPublicShopper(handle);
  if (!shopper) {
    // (a plain note, not a 404: those can't be sent once the page streams)
    return (
      <AppShell shopper={preview}>
        <div className="px-4 pt-10 md:mx-auto md:max-w-[400px]">
          <p className="text-[12px] text-heading">We couldn&apos;t find that shopper.</p>
          <Link
            href={preview ? "/shopper/profile" : "/shoppers"}
            className="mt-4 inline-flex h-9 items-center bg-accent px-4 text-[11px] font-semibold text-accent-text"
          >
            {preview ? "Back to my profile" : "See all shoppers"}
          </Link>
        </div>
      </AppShell>
    );
  }

  const { reviews, total } = await getShopperReviews(shopper.id).catch(() => ({ reviews: [], total: 0 }));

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

  return (
    <AppShell shopper={preview}>
      {/* the shopper looking at their own page, on the shopper side */}
      {preview && (
        <div className="mx-4 mt-3 flex items-center justify-between gap-3 bg-card px-3.5 py-2.5 text-card-text md:mt-6">
          <span className="text-[11px] font-semibold text-card-heading">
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
                <h1 className="text-[14px] font-semibold text-heading">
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
            <p className="max-w-[60ch] whitespace-pre-line px-4 pt-3 text-[11px] text-text">
              {shopper.bio}
            </p>
          )}

          {/* worlds */}
          <ul className="flex flex-wrap gap-1.5 px-4 pt-3">
            {shopper.worlds.map((w) => (
              <li key={w}>
                {preview ? (
                  // the preview stays on the shopper side: no links into the main app
                  <span className="block border border-line px-3 py-1.5 text-[11px] font-medium text-heading">{worldLabel(w)}</span>
                ) : (
                  <Link
                    href={`/worlds/${w}`}
                    className="block border border-line px-3 py-1.5 text-[11px] font-medium text-heading hover:border-heading"
                  >
                    {worldLabel(w)}
                  </Link>
                )}
              </li>
            ))}
          </ul>

          {/* stats */}
          <dl className="mx-4 mt-4 grid grid-cols-2 gap-px bg-line md:grid-cols-4">
            {stats.map((s) => (
              <div key={s.label} className="bg-bg px-3 py-2.5">
                <dt className="text-[10px] uppercase text-text">{s.label}</dt>
                <dd className="text-[11px] font-semibold text-heading">
                  {s.value}
                </dd>
              </div>
            ))}
          </dl>

          {/* what clients said */}
          <section className="pt-6">
            <h2 className="font-display px-4 text-[13px] text-heading md:text-[14px]">
              Ratings{total > 0 ? ` (${total})` : ""}
            </h2>
            <ShopperReviews reviews={reviews} total={total} own={preview} />
          </section>

          {/* pieces sourced: the shopper's own photos */}
          {shopper.portfolio.length > 0 && (
            <section className="pt-6">
              <h2 className="font-display px-4 text-[13px] text-heading md:text-[14px]">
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

        {/* how it works with this shopper (not for the shopper themselves) */}
        {preview ? (
          <aside className="px-4 pt-6 md:pt-0">
            <Link
              href="/shopper/profile"
              className="text-[11px] text-text hover:underline"
            >
              ← Back to my profile
            </Link>
          </aside>
        ) : shopper.isMe ? null : (
          <aside className="px-4 pt-6 md:pt-0">
            <div className="border border-line p-4">
              <h2 className="font-display text-[13px] text-heading">
                Shop with {shopper.name}
              </h2>
              <ol className="mt-2 space-y-1.5 text-[11px] text-text">
                <li>1. Send a request with photos or a link.</li>
                <li>2. Get a quote, usually within a day.</li>
                <li>3. They source it and check it before it ships.</li>
                <li>4. It ships to you, tracked.</li>
              </ol>
              <Link
                href={`/request?shopper=${shopper.handle}`}
                className="mt-4 flex h-9 items-center justify-center gap-2 bg-accent text-[12px] font-semibold text-accent-text"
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
