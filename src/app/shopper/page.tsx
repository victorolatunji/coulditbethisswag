import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { getOpenChats, getUserId } from "@/lib/deals";
import { getMyShopper, getShopperDashboard } from "@/lib/requests";
import { ShopperTabs } from "./ShopperTabs";

export const metadata: Metadata = { title: "Shopper" };

// The shopper's home: requests to quote on, their quotes, their deals.
export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Dashboard />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Dashboard() {
  if (!(await getUserId())) {
    return <Notice text="Sign in with your shopper account." href="/shopper/login" link="Shopper sign in" />;
  }
  const me = await getMyShopper();
  if (!me) {
    return (
      <Notice
        text="This page is for vetted shoppers. Want to source pieces for clients?"
        href="/info/become-a-shopper"
        link="Apply to become a shopper"
      />
    );
  }
  if (!me.vetted) {
    return <Notice text="Thanks for applying. We'll let you know once you're vetted, then you can start quoting." href="/" link="Back home" />;
  }

  const [board, chats] = await Promise.all([getShopperDashboard(), getOpenChats()]);
  return (
    <>
      <h1 className="font-display text-[22px] text-heading md:text-[26px]">Hi {me.name.split(" ")[0]}</h1>
      <p className="pt-0.5 text-[12px] text-text">
        {me.rating !== null ? `★ ${me.rating.toFixed(1)} · ` : ""}
        {me.finds} finds
      </p>
      <ShopperTabs
        requests={board?.requests ?? []}
        quotes={board?.quotes ?? []}
        deals={(chats ?? []).filter((c) => c.role === "shopper")}
      />
    </>
  );
}

function Notice({ text, href, link }: { text: string; href: string; link: string }) {
  return (
    <div className="pt-7 md:mx-auto md:max-w-[400px]">
      <p className="text-[14px] text-heading">{text}</p>
      <Link href={href} className="mt-4 inline-flex h-10 items-center bg-accent px-4 text-[13px] font-semibold text-accent-text">
        {link}
      </Link>
    </div>
  );
}
