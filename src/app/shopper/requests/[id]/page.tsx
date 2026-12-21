import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getUserId } from "@/lib/deals";
import { getMyShopper, getRequestForShopper } from "@/lib/requests";
import { ProductArt } from "@/components/ui/ProductArt";
import { BUDGETS, budgetLabel, findProduct } from "@/lib/sample-data";
import { QuoteForm } from "./QuoteForm";

export const metadata: Metadata = { title: "Send a quote" };

// One request, as a shopper sees it, with the quote form under it.
export default function Page({ params }: PageProps<"/shopper/requests/[id]">) {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[560px] md:pt-8">
        <Link href="/shopper/requests" className="text-[12px] font-medium text-text underline underline-offset-2">
          ‹ Back to requests
        </Link>
        <Suspense fallback={<div className="mt-3 h-[300px] bg-card/60" />}>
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
  if (!me || me.suspended) return <Notice text="For shoppers only." href="/shopper" link="Back" />;
  if (me.paused) return <Notice text="Quoting is paused while we review your strikes." href="/shopper/profile" link="See profile" />;
  const r = await getRequestForShopper(id);
  if (!r) return <Notice text="This request isn't available any more." href="/shopper" link="Back to dashboard" />;

  const band = BUDGETS.find((b) => b.id === r.budget);
  const item = findProduct(r.productId);
  const facts: [string, string | null][] = [
    ["World", r.world],
    ["Details", r.details || null],
    ["Budget", band ? budgetLabel(band, r.currency) : null],
    ["Ship to", r.shipTo],
  ];

  return (
    <>
      {item && (
        <div className="mt-3 grid h-36 place-items-center bg-white">
          <ProductArt kind={item.art} width={130} />
        </div>
      )}
      <h1 className="mt-3 font-display text-[22px] leading-tight text-heading">{r.title}</h1>
      {r.toMe && <p className="pt-1 text-[12px] font-semibold text-heading">Sent to you personally.</p>}

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 bg-card p-3.5 text-card-text">
        {facts
          .filter(([, v]) => v)
          .map(([k, v]) => (
            <div key={k}>
              <dt className="text-[10.5px] font-medium uppercase text-card-muted">{k}</dt>
              <dd className="text-[13px]">{v}</dd>
            </div>
          ))}
      </dl>
      {r.notes && <p className="mt-2 bg-card p-3.5 text-[13px] text-card-text">{r.notes}</p>}
      {r.links.map((l) => (
        <a key={l} href={l} target="_blank" rel="noopener noreferrer nofollow" className="mt-2 block truncate text-[12.5px] text-heading underline underline-offset-2">
          {l}
        </a>
      ))}
      {r.photos.length > 0 && (
        <div className="mt-2 grid grid-cols-3 gap-1.5">
          {r.photos.map((p) => (
            <a key={p} href={p} target="_blank" rel="noopener noreferrer">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={p} alt="Request photo" className="aspect-square w-full object-cover" />
            </a>
          ))}
        </div>
      )}

      <QuoteForm requestId={r.id} requestOpen={r.status === "open" || r.status === "quoted"} defaultCurrency={r.currency} quote={r.myQuote} />
    </>
  );
}

function Notice({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <div className="pt-7">
      <p className="text-[14px] text-heading">{text}</p>
      <Link href={href} className="mt-4 inline-flex h-10 items-center bg-accent px-4 text-[13px] font-semibold text-accent-text">
        {link}
      </Link>
    </div>
  );
}
