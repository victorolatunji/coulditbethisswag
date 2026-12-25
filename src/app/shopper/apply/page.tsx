import type { Metadata } from "next";
import { redirect } from "next/navigation";
import { Suspense } from "react";
import { BackToApp, LoginForm } from "@/app/login/LoginForm";
import { SignOutButton } from "@/app/me/SignOutButton";
import { WordmarkStacked } from "@/components/brand/Wordmark";
import { AppShell } from "@/components/ui/AppShell";
import { FaqList } from "@/components/ui/FaqList";
import { LocalTime } from "@/components/ui/LocalTime";
import { getUserId } from "@/lib/deals";
import { APPLY_FAQ } from "@/lib/faq";
import { getMyProfile } from "@/lib/profile";
import { createClient } from "@/lib/supabase/server";
import { ApplyForm } from "./ApplyForm";
import { OpenShopperSide } from "./OpenShopperSide";

// The one public page on the shopper side, so search engines may list it.
export const metadata: Metadata = {
  title: "Become a shopper",
  description: "Know where to find the pieces people dream about? Apply to shop for CouldItBeThis clients and set your own fee.",
  robots: { index: true, follow: true },
  alternates: { canonical: "/shopper/apply" },
};

// declined: when they can apply again (after 30 days), or null once they can.
// The database checks it too (apply_to_shop).
function againFrom(decidedAt: string) {
  const at = Date.parse(decidedAt) + 30 * 864e5;
  return at > Date.now() ? new Date(at).toISOString() : null;
}

export default function Page({ searchParams }: PageProps<"/shopper/apply">) {
  return (
    <AppShell shopper bare>
      <Suspense fallback={<div className="mx-4 mt-8 h-[40dvh] bg-white/5 md:mx-auto md:max-w-[400px]" />}>
        <Apply searchParams={searchParams} />
      </Suspense>
    </AppShell>
  );
}

const STEPS = ["Apply with your CouldItBeThis account.", "We email you a yes or no.", "Set up your profile and start quoting."];

function Intro() {
  return (
    <div className="mt-5">
      <h1 className="font-display text-[14px] leading-tight text-heading">Know where to find it? Get paid for it.</h1>
      <ol className="mt-3 space-y-px bg-card-muted/15">
        {STEPS.map((s, i) => (
          <li key={s} className="flex gap-2.5 bg-card px-3 py-2 text-[11px] text-card-text">
            <span className="w-2 flex-none font-display text-[11px] text-card-heading">{i + 1}</span>
            {s}
          </li>
        ))}
      </ol>
    </div>
  );
}

async function Apply({ searchParams }: { searchParams: PageProps<"/shopper/apply">["searchParams"] }) {
  const fromApp = (await searchParams).from === "app";
  const me = await getUserId();
  if (!me) {
    return (
      <LoginForm
        shopper
        apply
        intro={<Intro />}
        outro={<FaqList groups={APPLY_FAQ} />}
      />
    );
  }

  const supabase = await createClient();
  const [card, application, profile, open] = await Promise.all([
    supabase.from("shoppers").select("id").eq("id", me).maybeSingle(),
    supabase.from("shopper_applications").select("status, decided_at").eq("user_id", me).order("created_at", { ascending: false }).limit(1).maybeSingle(),
    getMyProfile(),
    supabase.from("shopper_countries").select("code"), // where we can pay shoppers
  ]);
  if (card.error || application.error) throw new Error("Couldn't load your application"); // never show the form by mistake
  if (card.data && !fromApp) redirect("/shopper");

  const last = application.data;
  const again = last?.status === "declined" && last.decided_at ? againFrom(last.decided_at) : null;
  const waiting = last?.status === "waiting";

  return (
    <div className="px-4 pb-10 pt-8 md:mx-auto md:max-w-[400px] md:pt-12">
      {fromApp && <BackToApp />}
      <div className="flex flex-col items-center">
        <WordmarkStacked width={116} />
        <span className="mt-1.5 border border-line px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-heading">Shoppers</span>
      </div>
      {card.data ? (
        // came from the main app's menu: the two stay apart, so no jump straight in
        <div className="mt-6 bg-card p-4 text-card-text">
          <h1 className="text-[13px] font-semibold text-card-heading">You&apos;re already a shopper</h1>
          <OpenShopperSide />
        </div>
      ) : waiting || again ? (
        <div className="mt-6 bg-card p-4 text-card-text">
          <h1 className="font-display text-[15px] text-card-heading">{waiting ? "We're reviewing your application" : "Not this time"}</h1>
          <p className="mt-1 text-[12px] text-card-muted">
            {waiting ? (
              <>
                We&apos;ll email <b className="break-all text-card-text">{profile?.email}</b> with our answer.
              </>
            ) : (
              <>
                You can apply again from <LocalTime iso={again!} look="day" />.
              </>
            )}
          </p>
        </div>
      ) : (
        <>
          <Intro />
          <ApplyForm name={profile?.name ?? ""} city={profile?.city ?? ""} email={profile?.email ?? ""} countries={open.data?.map((c) => c.code as string) ?? []} />
        </>
      )}
      <FaqList groups={APPLY_FAQ} />
      <div className="mt-6">
        <SignOutButton next={fromApp ? "/shopper/login?from=app" : "/shopper/login"} />
      </div>
    </div>
  );
}
