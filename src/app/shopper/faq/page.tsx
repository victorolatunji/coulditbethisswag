import type { Metadata } from "next";
import { AppShell } from "@/components/ui/AppShell";
import { FaqList } from "@/components/ui/FaqList";
import { SHOPPER_FAQ } from "@/lib/faq";

export const metadata: Metadata = { title: "Shopper FAQ" };

// FAQ for shoppers: worlds, usernames, quotes, strikes, getting vetted.
export default function Page() {
  return (
    <AppShell shopper>
      <div className="px-4 pt-4 md:max-w-[720px] md:pt-10">
        <h1 className="font-display text-[14px] leading-tight text-heading md:text-[16px]">Shopper FAQ</h1>
        <p className="pt-1 text-[11px] text-text">How the shopper side works.</p>
        <FaqList groups={SHOPPER_FAQ} />
        <div className="mt-8 flex items-center justify-between gap-3 bg-dock p-4 text-white">
          <span className="text-[11px]">Still have a question?</span>
          {/* email, not the main app's contact page: shoppers stay on their side */}
          <a href="mailto:shoppers@coulditbethis.com" className="flex-none bg-white px-4 py-2 text-[11px] font-semibold text-cobalt">
            Email us
          </a>
        </div>
      </div>
    </AppShell>
  );
}
