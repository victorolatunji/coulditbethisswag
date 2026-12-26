"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { connectLook, getConnect } from "@/lib/connect";
import type { Need, Payout } from "@/lib/payouts";

// Stripe's form has many small pages. Four plain steps above it say where you
// are. Its page names can change: an unknown one keeps the step we were on.
const STEPS = ["Details", "Bank", "Review", "Photo ID"];
function stepOf(page: string) {
  if (/external_account|bank_account/.test(page)) return 1;
  if (/^summary|terms_of_service/.test(page)) return 2;
  if (/verif|document/.test(page)) return 3;
  if (/business|details|persons/.test(page)) return 0;
  return null;
}

const NEEDS: Record<Need, string> = { details: "a few details", bank: "your bank account", id: "your photo ID" };

// Stripe's own form, inside our page and in our colours: what's typed goes
// to Stripe only. Once it's done: a note if Stripe needs more, and payouts.
export function PayoutForm({ userId, start }: { userId: string; start: Payout }) {
  const router = useRouter();
  const box = useRef<HTMLDivElement>(null);
  const [{ state, needs }, setPayout] = useState(start);
  const [step, setStep] = useState(0);
  const [showing, setShowing] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [round, setRound] = useState(0); // a closed form opens again as a new one
  const filling = state === "none" || state === "started";

  useEffect(() => {
    let gone = false;
    let part: HTMLElement | null = null;
    const failed = () => !gone && setError("Couldn't open the form here. Open it at Stripe instead.");
    const dark = window.matchMedia("(prefers-color-scheme: dark)");
    const recolour = () => void getConnect(userId).then((c) => c.update({ appearance: connectLook() }), () => {});

    getConnect(userId)
      .then((connect) => {
        if (gone) return;
        const shown = () => !gone && setShowing(true);
        if (filling) {
          const form = connect.create("account-onboarding");
          form.setCollectionOptions({ fields: "eventually_due" }); // everything at once, not a second round later
          form.setOnLoaderStart(shown);
          form.setOnLoadError(failed);
          form.setOnStepChange(({ step: page }) => {
            if (gone) return;
            setStep((now) => stepOf(page) ?? now);
            window.scrollTo(0, 0); // the next page starts at its top
          });
          form.setOnExit(async () => {
            const answer = await fetch("/api/payouts/status", { method: "POST" })
              .then((r) => r.json())
              .catch(() => null);
            if (gone) return;
            router.refresh(); // Profile shows the new state too
            if (!answer?.state) return setError(answer?.error ?? "Couldn't check. Refresh the page.");
            setError("");
            setPayout(answer);
            setStep(0);
            setShowing(false);
            setRound((n) => n + 1);
          });
          part = form;
        } else {
          const banner = connect.create("notification-banner");
          banner.setCollectionOptions({ fields: "eventually_due" });
          part = banner;
        }
        box.current?.append(part);
      })
      .catch(failed);
    dark.addEventListener("change", recolour);
    return () => {
      gone = true;
      part?.remove();
      dark.removeEventListener("change", recolour);
    };
  }, [userId, filling, round, router]);

  // the keyboard is open: room below the form for its height, so the last
  // fields can always be scrolled above it
  const [keyboard, setKeyboard] = useState(0);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!vv) return;
    const fit = () => {
      const covered = document.documentElement.clientHeight - vv.height * vv.scale;
      setKeyboard(covered > 120 ? Math.round(covered) : 0);
    };
    vv.addEventListener("resize", fit);
    return () => vv.removeEventListener("resize", fit);
  }, []);

  // back from Stripe's page: the button works again
  useEffect(() => {
    const back = () => setBusy(false);
    window.addEventListener("pageshow", back);
    return () => window.removeEventListener("pageshow", back);
  }, []);

  async function openStripe() {
    setBusy(true);
    setError("");
    const answer = await fetch("/api/payouts/start", { method: "POST" })
      .then((r) => r.json())
      .catch(() => null);
    if (answer?.url) return window.location.assign(answer.url);
    setBusy(false);
    setError(answer?.error ?? "Couldn't open the page. Try again.");
  }

  const left = needs.map((n) => NEEDS[n]).join(" and ");

  return (
    <>
      <PaidTop step={filling ? step : undefined} />
      <div className="flex-1 bg-card p-4 text-card-text">
        {filling ? (
          <>
            {state === "started" && left && <p className="mb-3 border-l-2 border-card-down pl-2.5 text-[11px] font-semibold">Not done yet. Still needed: {left}.</p>}
            {!showing && !error && <p className="text-[11px] text-card-muted">Opening…</p>}
          </>
        ) : (
          <p className="text-[11px]">
            {state === "ready" ? "✓ Your bank details are in. We can pay you." : "Stripe is checking your details. This can take a little while."}
            {left && <b className="mt-1 block font-semibold">Still needed: {left}.</b>}
          </p>
        )}
        <div ref={box} />
        {error && (
          <p role="alert" className="mt-2 text-[11px] text-card-down">
            {error}
          </p>
        )}
        {state === "ready" && (
          <button type="button" disabled={busy} onClick={openStripe} className="mt-3 h-9 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
            {busy ? "One moment…" : "See my payouts at Stripe"}
          </button>
        )}
      </div>
      <p className="mt-2 flex-none text-[10px] text-text">
        {filling ? "Use your legal name here. Clients only see the name on your profile. " : "Stripe keeps your bank details safe."}
        {filling && (
          <button type="button" disabled={busy} onClick={openStripe} className="underline underline-offset-2">
            {busy ? "One moment…" : "Form not working? Open it at Stripe"}
          </button>
        )}
      </p>
      <div aria-hidden="true" className="flex-none" style={{ height: keyboard }} />
    </>
  );
}

// the title and the steps, always on top while the form scrolls under them
export function PaidTop({ step }: { step?: number }) {
  return (
    <div className="sticky top-[calc(var(--safe-top)+min(env(safe-area-inset-top,0px),8px))] z-30 flex-none bg-bg pb-3 pt-2 md:static">
      <div className="flex items-center gap-1">
        <Link href="/shopper/profile" aria-label="Back to profile" className="-ml-2 grid size-8 flex-none place-items-center text-[14px] text-heading">
          ‹
        </Link>
        <h1 className="font-display text-[14px] text-heading">Getting paid</h1>
      </div>
      {step !== undefined && (
        <ol className="mt-2 grid grid-cols-4 gap-1.5">
          {STEPS.map((label, i) => (
            <li
              key={label}
              aria-current={i === step ? "step" : undefined}
              className={`border-t-2 pt-1 text-[10px] ${i === step ? "border-heading font-semibold text-heading" : "border-line text-text"}`}
            >
              {label}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}
