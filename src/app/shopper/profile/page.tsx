import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { initials } from "@/lib/chats";
import { SignOutButton } from "@/app/me/SignOutButton";
import { PageTitle, shopperGate } from "../shared";

export const metadata: Metadata = { title: "Shopper profile" };

export default function Page() {
  return (
    <AppShell shopper>
      <div className="px-4 pt-3 md:max-w-[560px] md:pt-8">
        <Suspense fallback={<div className="mt-3 h-[200px] bg-card/60" />}>
          <Profile />
        </Suspense>
      </div>
    </AppShell>
  );
}

async function Profile() {
  const { me, notice } = await shopperGate("/shopper/profile");
  if (!me) return notice;
  return (
    <>
      <PageTitle>Profile</PageTitle>
      <div className="mt-3 bg-card p-4 text-card-text">
        <div className="flex items-center gap-3">
          <span className="grid size-12 flex-none place-items-center overflow-hidden rounded-full bg-card-accent text-[14px] font-bold text-card-accent-text">
            {me.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.photo} alt="" className="size-full object-cover" />
            ) : (
              initials(me.name)
            )}
          </span>
          <span className="min-w-0">
            <b className="block text-[15px] text-card-heading">{me.name}</b>
            <small className="block text-[12px] text-card-muted">
              @{me.handle} · {me.city}
            </small>
          </span>
        </div>
        <dl className="mt-3 grid grid-cols-3 gap-2 text-center">
          {[
            ["Rating", me.rating !== null ? `★ ${me.rating.toFixed(1)}` : "New"],
            ["Ratings", String(me.ratings)],
            ["Finds", String(me.finds)],
          ].map(([k, v]) => (
            <div key={k} className="border border-line py-2">
              <dt className="text-[10px] uppercase text-card-muted">{k}</dt>
              <dd className="text-[14px] font-semibold text-card-heading">{v}</dd>
            </div>
          ))}
        </dl>
        <Link href={`/shoppers/${me.handle}`} className="mt-3 flex h-10 items-center justify-center border border-card-accent text-[13px] font-semibold text-card-heading">
          See my public profile
        </Link>
        <Link href="/shopper/profile/edit" className="mt-2 flex h-10 items-center justify-center bg-card-accent text-[13px] font-semibold text-card-accent-text">
          Edit profile
        </Link>
      </div>
      <div className="mt-4">
        <SignOutButton next="/shopper/login" />
      </div>
    </>
  );
}
