import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { FAQ } from "@/lib/faq";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Answers to common questions about requests, quotes, authenticity, paying, shipping and shoppers.",
};

// FAQ: grouped questions that open in place. Square cards, like the rest.
export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-4 md:max-w-[720px] md:pt-10">
        <h1 className="font-display text-[22px] leading-tight text-heading md:text-[26px]">FAQ</h1>
        <p className="pt-1 text-[13.5px] text-text">The things people ask us most.</p>

        {FAQ.map((g) => (
          <section key={g.title} className="pt-6">
            <h2 className="pb-1.5 text-[11px] font-medium uppercase text-text">{g.title}</h2>
            <ul className="space-y-px bg-card-muted/15">
              {g.items.map((f) => (
                <li key={f.q} className="bg-card text-card-text">
                  <details className="group">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[13.5px] font-semibold [&::-webkit-details-marker]:hidden">
                      {f.q}
                      <span aria-hidden="true" className="flex-none text-[18px] font-normal text-card-muted transition-transform group-open:rotate-45">
                        +
                      </span>
                    </summary>
                    <p className="px-4 pb-3.5 text-[13px] leading-relaxed text-card-muted">{f.a}</p>
                  </details>
                </li>
              ))}
            </ul>
          </section>
        ))}

        <div className="mt-8 flex items-center justify-between gap-3 bg-dock p-4 text-white">
          <span className="text-[13px]">Still have a question?</span>
          <Link href="/info/contact" className="flex-none bg-white px-4 py-2 text-[12.5px] font-semibold text-cobalt">
            Contact us
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
