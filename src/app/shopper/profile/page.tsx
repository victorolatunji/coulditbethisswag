import type { Metadata } from "next";
import Link from "next/link";
import { Suspense } from "react";
import { AppShell } from "@/components/ui/AppShell";
import { initials } from "@/lib/chats";
import { NotificationToggles } from "@/app/me/NotificationToggles";
import { SignOutButton } from "@/app/me/SignOutButton";
import { AddToHomeRow } from "@/components/ui/AddToHome";
import { AllowAlerts } from "@/components/ui/AllowAlerts";
import { MessageTeam } from "@/components/support/MessageTeam";
import { NewBadge, VettedBadge } from "@/components/ui/VettedBadge";
import { getNotifySettings } from "@/lib/profile";
import { getPayoutState } from "@/lib/payouts";
import { getMyShopper } from "@/lib/requests";
import { createClient } from "@/lib/supabase/server";
import { PageTitle, shopperGate } from "../shared";
import { PayoutCard } from "./PayoutCard";
import { AppealForm, ApplyButton } from "./Vetting";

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
  const { me: gate, notice } = await shopperGate("/shopper/profile");
  if (!gate) return notice;
  const me = (await getMyShopper())!;
  const { data: flags } = await (await createClient())
    .from("chat_flags")
    .select("id, original, appeal_status, created_at")
    .eq("sender_id", me.id)
    .eq("status", "strike")
    .order("created_at", { ascending: false });
  const strikes = flags ?? [];

  const payout = await getPayoutState(me.id);
  const banked = payout === "ready" || payout === "checking";

  // what it takes to be vetted
  const checks: [string, boolean][] = [
    ["Profile photo", !!me.photo],
    ["Bio (20+ characters)", me.bio.trim().length >= 20],
    ["2+ worlds", me.worlds.length >= 2],
    ["3+ photos of pieces sourced", me.portfolio.length >= 3],
    ["3+ finished deals", me.finds >= 3],
    ["Rating 4.5★ or more", me.rating === null || me.rating >= 4.5],
    ["No strikes", me.strikes === 0],
  ];
  const ready = checks.every(([, ok]) => ok);

  return (
    <>
      <PageTitle>Profile</PageTitle>
      <div className="mt-3 overflow-hidden bg-card text-card-text">
        <AllowAlerts side="shopper" onCard />
        <NotificationToggles side="shopper" settings={await getNotifySettings()} />
      </div>
      <Suspense>
        <PayoutCard shopperId={me.id} />
      </Suspense>
      <MessageTeam side="shopper" className="mt-3" />
      <AddToHomeRow side="shopper" className="mt-3" />
      <Link href="/shopper/faq" className="mt-2 inline-block text-[11px] font-semibold text-heading underline underline-offset-2">
        Shopper FAQ
      </Link>
      <div className="mt-3 bg-card p-4 text-card-text">
        <div className="flex items-center gap-3">
          <span className="grid size-10 flex-none place-items-center overflow-hidden rounded-full bg-card-accent text-[12px] font-bold text-card-accent-text">
            {me.photo ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={me.photo} alt="" className="size-full object-cover" />
            ) : (
              initials(me.name)
            )}
          </span>
          <span className="min-w-0">
            <b className="flex items-center gap-2 text-[13px] text-card-heading">
              {me.name} {me.vetted ? <VettedBadge /> : <NewBadge />}
            </b>
            <small className="block text-[11px] text-card-muted">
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
              <dd className="text-[12px] font-semibold text-card-heading">{v}</dd>
            </div>
          ))}
        </dl>
        <Link href="/shopper/profile/public" className="mt-3 flex h-9 items-center justify-center border border-card-accent text-[11px] font-semibold text-card-heading">
          See my public profile
        </Link>
        <Link href="/shopper/profile/edit" className="mt-2 flex h-9 items-center justify-center bg-card-accent text-[11px] font-semibold text-card-accent-text">
          Edit profile
        </Link>
      </div>
      {/* strikes, with an appeal each */}
      {strikes.length > 0 && (
        <div className="mt-3 bg-card p-4 text-card-text">
          <h2 className="text-[12px] font-semibold text-card-heading">
            Strikes: {me.strikes}/3{me.paused && !me.suspended ? " · quoting paused" : ""}
          </h2>
          <ul className="mt-2 space-y-3">
            {strikes.map((f) => (
              <li key={f.id} className="border-l-2 border-card-down pl-2.5">
                <p className="text-[11px]">&ldquo;{f.original}&rdquo;</p>
                {f.appeal_status === "open" && <p className="pt-1 text-[11px] text-card-muted">Appeal sent.</p>}
                {f.appeal_status === "kept" && <p className="pt-1 text-[11px] text-card-muted">Appeal declined.</p>}
                {f.appeal_status === "removed" && <p className="pt-1 text-[11px] text-card-muted">Strike removed.</p>}
                {!f.appeal_status && <AppealForm flagId={f.id} />}
              </li>
            ))}
          </ul>
        </div>
      )}

      {/* getting vetted */}
      {!me.vetted && (
        <div className="mt-3 bg-card p-4 text-card-text">
          <h2 className="flex items-center gap-2 text-[12px] font-semibold text-card-heading">
            Get <VettedBadge />
          </h2>
          <ul className="mt-2 space-y-1.5">
            {checks.map(([label, ok]) => (
              <li key={label} className="flex items-center gap-2 text-[11px]">
                <span
                  aria-hidden="true"
                  className={`grid size-4 flex-none place-items-center text-[10px] font-bold ${ok ? "bg-card-accent text-card-accent-text" : "border border-card-muted/50"}`}
                >
                  {ok ? "✓" : ""}
                </span>
                <span className={ok ? "" : "text-card-muted"}>{label}</span>
              </li>
            ))}
            <li className="flex items-center gap-2 text-[11px] text-card-muted">
              <span aria-hidden="true" className={`grid size-4 flex-none place-items-center text-[10px] font-bold ${banked ? "bg-card-accent text-card-accent-text" : "border border-dashed border-card-muted/50"}`}>
                {banked && "✓"}
              </span>
              <span className={banked ? "text-card-text" : ""}>{payout ? "Bank details and ID" : "ID check and payouts (soon)"}</span>
            </li>
          </ul>
          {me.applied ? (
            <p className="mt-3 border border-card-accent px-3 py-2 text-[11px] font-semibold text-card-heading">Applied. We&apos;ll let you know.</p>
          ) : (
            <ApplyButton ready={ready} />
          )}
        </div>
      )}

      <div className="mt-4">
        <SignOutButton next="/shopper/login" />
      </div>
    </>
  );
}
