import type { Metadata } from "next";
import Link from "next/link";
import { AppShell } from "@/components/ui/AppShell";
import { Suspense } from "react";
import { chatTime, initials, MAX_CHATS } from "@/lib/chats";
import { getOpenChats } from "@/lib/deals";
import { getMyRequests, sampleRequest } from "@/lib/requests";
import { MyRequests } from "./MyRequests";

export const metadata: Metadata = { title: "Orders" };

// Your open deal chats (live), then two tabs: Requests (with the quotes on
// them) and Orders (accepted ones: in progress and past).
export default function Page() {
  return (
    <AppShell>
      <div className="px-4 pt-3 md:max-w-[720px] md:pt-8">
        <h1 className="font-display text-[22px] text-heading md:text-[26px]">Orders</h1>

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
  const real = await getMyRequests();
  const demo = process.env.ADMIN_DEMO === "1"; // a sample request with two quotes, to try it out
  const requests = demo ? [sampleRequest(), ...(real ?? [])] : real;
  if (requests === null) {
    return (
      <Link href="/login?next=/orders" className="mt-5 flex items-center justify-between bg-card p-3 text-[13px] font-semibold text-card-heading">
        Sign in to see your requests and quotes <span aria-hidden="true">›</span>
      </Link>
    );
  }
  return <MyRequests requests={requests} />;
}

// your open deal chats, from Supabase
async function Chats() {
  const chats = await getOpenChats();
  return (
    <>
      <div className="mt-3 flex items-baseline justify-between">
        <h2 className="text-[11px] font-medium uppercase text-text">Chats</h2>
        {chats && (
          <span className="text-[11px] text-text">
            {chats.length} of {MAX_CHATS} open
          </span>
        )}
      </div>
      {chats === null ? (
        <Link href="/login?next=/orders" className="mt-1.5 flex items-center justify-between bg-dock p-3 text-[13px] font-semibold text-white">
          Sign in to see your deal chats <span aria-hidden="true">›</span>
        </Link>
      ) : chats.length === 0 ? (
        <p className="mt-1.5 bg-dock p-3 text-[12.5px] text-white/70">No open chats yet.</p>
      ) : (
        <ul className="mt-1.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
          {chats.map((c) => (
            <li key={c.id}>
              <Link href={`/chats/${c.id}`} className="flex items-center gap-3 bg-dock p-3 text-white">
                <span className="grid size-[38px] flex-none place-items-center overflow-hidden rounded-full bg-white text-[11px] font-bold text-cobalt">
                  {c.other.photo ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={c.other.photo} alt="" className="size-full object-cover" />
                  ) : (
                    initials(c.other.name)
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[13px]">{c.title}</b>
                  {c.hold ? (
                    <small className="block truncate text-[11.5px] font-semibold text-white">{c.hold}</small>
                  ) : (
                    <small className="block truncate text-[11.5px] text-white/60">{c.last?.body ?? `with ${c.other.name}`}</small>
                  )}
                </span>
                <span className="flex-none text-[10px] text-white/50">{chatTime(c.at)}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
      <p className="pt-1.5 text-[10.5px] text-text/70">Chats open when you accept a quote.</p>
    </>
  );
}
