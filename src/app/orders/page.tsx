import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { Suspense } from "react";
import { MAX_CHATS } from "@/lib/chats";
import { getOpenChats } from "@/lib/deals";
import { AskToAdd } from "@/components/ui/AddToHome";
import { OrderTracker } from "@/components/ui/OrderTracker";
import { paymentsOn } from "@/lib/payments";
import { getMyRequests } from "@/lib/requests";
import { MyRequests } from "./MyRequests";

export const metadata: Metadata = { title: "Orders" };

// Your open deal chats (live), then two tabs: Requests (with the quotes on
// them) and Orders (accepted ones: in progress and past).
export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <h1 className="font-display text-[14px] text-heading md:text-[16px]">Orders</h1>

        {/* open deal chats (one per accepted quote, up to 5) */}
        <Suspense fallback={<div className="mt-3 h-[84px] bg-dock/60" />}>
          <Chats />
        </Suspense>

        <Suspense fallback={<div className="mt-1.5 h-[120px] bg-card/60" />}>
          <Requests />
        </Suspense>
      </div>
    </AppShell>
  );
}

// your requests and their quotes
async function Requests() {
  const requests = await getMyRequests();
  if (requests === null) {
    return (
      <Link href="/login?next=/orders" className="mt-5 flex items-center justify-between bg-card p-3 text-[11px] font-semibold text-card-heading">
        Sign in to see your requests and quotes <span aria-hidden="true">›</span>
      </Link>
    );
  }
  return (
    <>
      {/* a quote is waiting: the moment to offer alerts on the phone */}
      {requests.some((r) => !r.deal && r.quotes.some((q) => q.status === "pending")) && <AskToAdd side="client" />}
      <MyRequests requests={requests} payments={paymentsOn()} />
    </>
  );
}

// your open deal chats, from Supabase
async function Chats() {
  const chats = await getOpenChats("client");
  return (
    <>
      <div className="mt-3 flex items-baseline justify-between">
        <h2 className="text-[10px] font-medium uppercase text-text">Live orders</h2>
        {chats && (
          <span className="text-[10px] text-text">
            {chats.length} of {MAX_CHATS} open
          </span>
        )}
      </div>
      {chats === null ? (
        <Link href="/login?next=/orders" className="mt-1.5 flex items-center justify-between bg-dock p-3 text-[11px] font-semibold text-white">
          Sign in to see your deal chats <span aria-hidden="true">›</span>
        </Link>
      ) : chats.length === 0 ? (
        <p className="mt-1.5 text-[11px] text-text">No live orders yet.</p>
      ) : (
        <OrderTracker deals={chats} side="client" base="/chats" />
      )}
      <p className="pt-1.5 text-[10px] text-text/70">Chats open when you accept a quote.</p>
    </>
  );
}
