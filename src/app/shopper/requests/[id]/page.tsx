import type { Metadata } from "next";
import { PhotoViewer } from "@/components/ui/PhotoViewer";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { LocalTime } from "@/components/ui/LocalTime";
import { ItemPhoto } from "@/components/ui/ItemPhoto";
import { getUserId } from "@/lib/deals";
import { paymentsOn } from "@/lib/payments";
import { getMyShopper, getRequestForShopper, toldTeam } from "@/lib/requests";
import { BUDGETS, budgetLabel, budgetMax, worldLabel } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/server";
import type { SizePrice } from "@/lib/ship-prices";
import { NotAllowed } from "./NotAllowed";
import { QuoteForm } from "./QuoteForm";

export const metadata: Metadata = { title: "Send a quote" };

// One request, as a shopper sees it, with the quote form under it.
export default function Page({ params }: PageProps<"/shopper/requests/[id]">) {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[560px] md:pt-8">
        <Link href="/shopper/requests" className="text-[11px] font-medium text-text underline underline-offset-2">
          ‹ Back to requests
        </Link>
        <Suspense fallback={<div className="mt-3 h-[300px]" />}>
          <Request params={params} />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Request({ params }: { params: PageProps<"/shopper/requests/[id]">["params"] }) {
  const { id } = await params;
  if (!(await getUserId())) return <Notice text="Sign in with your shopper account." href={`/shopper/login?next=/shopper/requests/${id}`} link="Shopper sign in" />;
  const me = await getMyShopper();
  if (!me) return <Notice text="For shoppers only." href="/shopper" link="Back" />;
  if (me.suspended) return <Notice text="Your shopper account is suspended." href="/shopper/profile" link="See why" />;
  if (!me.handleChosen) return <Notice text="Choose your username first." href="/shopper" link="Choose username" />;
  if (me.paused) return <Notice text={me.pausedUntil ? <>Quoting is paused until <LocalTime iso={me.pausedUntil} look="day" />.</> : "Quoting is paused."} href="/shopper/profile" link="See why" />;
  const r = await getRequestForShopper(id);
  if (!r) return <Notice text="This request isn't available any more." href="/shopper" link="Back to dashboard" />;
  const told = await toldTeam(r.id);

  const band = BUDGETS.find((b) => b.id === r.budget);
  const cadOnly = paymentsOn(); // paid in Canadian dollars, so quoted in them
  const currency = cadOnly ? "CAD" : r.currency;
  // our shipping estimate for each parcel size, from here to there
  const { data: sizes } = cadOnly ? await (await createClient()).rpc("quote_shipping", { p_request: r.id }) : { data: null };
  const facts: [string, string | null][] = [
    ["World", r.world && worldLabel(r.world)],
    ["Details", r.details || null],
    ["Budget", band ? budgetLabel(band, currency) : null],
    ["Ship to", r.shipTo],
  ];

  return (
    <>
      {/* the piece on the page itself, no card: photo beside its name and facts */}
      <div className="mt-3 flex items-center gap-4">
        {r.itemPhoto && <ItemPhoto src={r.itemPhoto} alt={r.title} px={112} className="max-h-28 w-28 flex-none" />}
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[14px] leading-tight text-heading">{r.title}</h1>
          {r.toMe && <p className="pt-1 text-[11px] font-semibold text-heading">Sent to you personally.</p>}
          <dl className="mt-2.5 grid grid-cols-2 gap-x-3 gap-y-2.5">
            {facts
              .filter(([, v]) => v)
              .map(([k, v]) => (
                <div key={k} className="min-w-0 border-l border-line pl-2">
                  <dt className="text-[10px] text-text">{k}</dt>
                  <dd className="text-[11px] font-semibold leading-tight text-heading">{v}</dd>
                </div>
              ))}
          </dl>
        </div>
      </div>
      {r.notes && <p className="mt-3 whitespace-pre-line border-l border-line pl-2 text-[11px] text-heading">{r.notes}</p>}
      {r.links.map((l) => (
        <a key={l} href={l} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 block truncate text-[11px] text-heading underline underline-offset-2">
          {l}
        </a>
      ))}
      {r.photos.length > 0 && (
        <PhotoViewer photos={r.photos} alt="Request photo" className="mt-2 grid grid-cols-4 gap-1.5 md:grid-cols-6" />
      )}

      <QuoteForm
        requestId={r.id}
        requestOpen={r.status === "open" || r.status === "quoted"}
        defaultCurrency={currency}
        cadOnly={cadOnly}
        speed={r.speed}
        sizes={((sizes ?? []) as SizePrice[]).map((s) => ({ ...s, price: Number(s.price) }))}
        budget={band ? budgetMax(band, currency) : null}
        quote={r.myQuote}
      />
      {(r.status === "open" || r.status === "quoted") && <NotAllowed id={r.id} told={told} />}
    </>
  );
}

function Notice({ text, href, link }: { text: React.ReactNode; href: string; link: string }) {
  return (
    <div className="pt-7">
      <p className="text-[12px] text-heading">{text}</p>
      <Link href={href} className="mt-4 inline-flex h-9 items-center bg-accent px-4 text-[11px] font-semibold text-accent-text">
        {link}
      </Link>
    </div>
  );
}
