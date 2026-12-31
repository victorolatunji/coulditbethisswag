import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Suspense } from "react";
import { Motto } from "@/components/brand/Motto";
import { AppShell } from "@/components/ui/AppShell";
import { INFO_PAGES } from "@/lib/menu";
import { MOTTOS } from "@/lib/motto";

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
      <h1 className="font-display text-[14px] leading-tight text-heading md:text-[16px]">{page.title}</h1>
      <p className="pt-1 text-[11px] text-text">{page.intro}</p>
      {page.story && (
        <div className="mt-5 max-w-[460px] space-y-3 text-[12px] leading-relaxed text-text">
          {page.story.map((line, i) => (
            // the first and last lines stand out a little
            <p key={line} className={i === 0 || i === page.story!.length - 1 ? "font-semibold text-heading" : undefined}>
              {line}
            </p>
          ))}
          <p className="text-heading">
            <Motto>{MOTTOS.client[0]}</Motto>
          </p>
        </div>
      )}
      {page.points.length > 0 && (
        <ol className="mt-5 space-y-2">
          {page.points.map((point, i) => (
            <li key={point} className="flex gap-3 bg-card px-3.5 py-2 text-[11px] text-card-text">
              <span className="font-display text-[11px] leading-[1.45] text-card-heading">{i + 1}</span>
              {point}
            </li>
          ))}
        </ol>
      )}
      {page.emails && (
        <ul className="mt-4 space-y-px bg-card-muted/15">
          {page.emails.map((e) => (
            <li key={e.address}>
              <a href={`mailto:${e.address}`} className="flex items-center justify-between gap-3 bg-card px-4 py-3 text-card-text">
                <span className="min-w-0">
                  <span className="block text-[10px] uppercase text-card-muted">{e.label}</span>
                  <span className="block truncate text-[11px] font-semibold">{e.address}</span>
                </span>
                <span aria-hidden="true" className="text-card-muted">›</span>
              </a>
            </li>
          ))}
        </ul>
      )}
      <Link href="/request" className="mt-6 inline-flex h-9 items-center bg-accent px-5 text-[11px] font-semibold text-accent-text">
        Request a piece
      </Link>
    </article>
  );
}
