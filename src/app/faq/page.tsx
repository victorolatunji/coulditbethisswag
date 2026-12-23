import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { FaqList } from "@/components/ui/FaqList";
import { FAQ } from "@/lib/faq";

export const metadata: Metadata = {
  title: "FAQ",
  description: "Answers to common questions about requests, quotes, authenticity, paying, shipping and shoppers.",
};

// FAQ for clients. Shoppers have their own: /shopper/faq
export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-4 md:max-w-[720px] md:pt-10">
        <h1 className="font-display text-[17px] leading-tight text-heading md:text-[20px]">FAQ</h1>
        <p className="pt-1 text-[12px] text-text">The things people ask us most.</p>

        <FaqList groups={FAQ} />
        <p className="pt-5 text-[12px] text-text">
          A shopper?{" "}
          <Link href="/shopper/faq" className="font-semibold text-heading underline underline-offset-2">
            See the shopper FAQ
          </Link>
        </p>

        <div className="mt-8 flex items-center justify-between gap-3 bg-dock p-4 text-white">
          <span className="text-[12px]">Still have a question?</span>
          <Link href="/info/contact" className="flex-none bg-white px-4 py-2 text-[12px] font-semibold text-cobalt">
            Contact us
          </Link>
        </div>
      </div>
    </AppShell>
  );
}
