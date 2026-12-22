import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { INFO_PAGES } from "@/lib/menu";

function findPage(slug: string) {
  return INFO_PAGES.find((p) => p.slug === slug);
}

export function generateStaticParams() {
  return INFO_PAGES.map((p) => ({ slug: p.slug }));
}

export async function generateMetadata({ params }: PageProps<"/info/[slug]">): Promise<Metadata> {
  const page = findPage((await params).slug);
  return { title: page?.title ?? "Info", description: page?.intro };
}

// Short info pages opened from the hamburger menu (help, policies, etc.).
export default function Page({ params }: PageProps<"/info/[slug]">) {
  return (
    <AppShell>
      <Suspense fallback={<div className="mx-4 mt-6 h-[40dvh] bg-white/5" />}>
        <InfoDetail params={params} />
      </Suspense>
    </AppShell>
  );
}

async function InfoDetail({ params }: { params: PageProps<"/info/[slug]">["params"] }) {
  const page = findPage((await params).slug);
  if (!page) notFound();

  return (
    <article className="px-4 pt-4 md:max-w-[680px] md:pt-10">
      <h1 className="font-display text-[22px] leading-tight text-heading md:text-[26px]">{page.title}</h1>
      <p className="pt-1 text-[13.5px] text-text">{page.intro}</p>
      <ol className="mt-5 space-y-2">
        {page.points.map((point, i) => (
          <li key={point} className="flex gap-3 bg-card p-3.5 text-[13px] text-card-text">
            <span className="font-display text-[15px] text-card-heading">{i + 1}</span>
            {point}
          </li>
        ))}
      </ol>
      {page.emails && (
        <ul className="mt-4 space-y-px bg-card-muted/15">
          {page.emails.map((e) => (
            <li key={e.address}>
              <a href={`mailto:${e.address}`} className="flex items-center justify-between gap-3 bg-card px-4 py-3 text-card-text">
                <span className="min-w-0">
                  <span className="block text-[11px] uppercase text-card-muted">{e.label}</span>
                  <span className="block truncate text-[13.5px] font-semibold">{e.address}</span>
                </span>
                <span aria-hidden="true" className="text-card-muted">›</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      {page.slug === "become-a-shopper" ? (
        <p className="pt-5 text-[12.5px] text-text">Applications open soon. Sign-up comes with accounts.</p>
      ) : (
        <Link
          href="/request"
          className="mt-6 inline-flex h-10 items-center bg-accent px-5 text-[13px] font-semibold text-accent-text"
        >
          Request a piece
        </Link>
      )}
    </article>
  );
}
