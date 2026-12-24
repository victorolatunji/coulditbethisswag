"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { addIt, holdAsks, inHomeApp, phoneKind } from "@/lib/home-screen";
import { checkState, getState, subscribe, turnOn } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

type Device = "app" | "iphone" | "android" | "computer";
const device = (): Device => (inHomeApp() ? "app" : (phoneKind() ?? "computer"));

// A new shopper's first setup, on their Home: profile, home screen, alerts.
// Every step can be skipped. The step is saved on their shopper card, so it
// carries on inside the home screen app. iPhones only allow alerts in there,
// so in Safari the last step is adding the app.
export function SetupCard({ id, saved, profileDone }: { id: string; saved: number; profileDone: boolean }) {
  const router = useRouter();
  const on = useSyncExternalStore<Device | null>(() => () => {}, device, () => null);
  const alerts = useSyncExternalStore(subscribe, getState, () => null);
  const [checked, setChecked] = useState(false); // looked at how alerts are on this device
  const [step, setStep] = useState<number | null>(saved);
  const [tried, setTried] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const save = useCallback(
    async (next: number | null) => {
      setBusy(true);
      setError("");
      const { error } = await createClient().from("shoppers").update({ setup_step: next }).eq("id", id);
      setBusy(false);
      if (error) return setError("Couldn't save. Try again.");
      setStep(next);
      setTried(false);
      if (next === null) router.refresh();
    },
    [id, router],
  );

  // the step to show here: what's already done, or can't be done, is passed over
  let show = step;
  if (show === 1 && profileDone) show = 2;
  if (show === 2 && (on === "app" || on === "computer")) show = 3;
  if (show === 3 && on === "iphone") show = 2;
  const finished = show === 3 && checked && (alerts === "on" || alerts === null);

  // the usual pop-ups ask for the same things: they wait
  useEffect(() => {
    holdAsks(true);
    return () => holdAsks(false);
  }, []);
  useEffect(() => {
    checkState("shopper").finally(() => setChecked(true));
  }, []);
  // Android: added from the browser's own box
  useEffect(() => {
    const onAdded = () => void save(3);
    window.addEventListener("appinstalled", onAdded);
    return () => window.removeEventListener("appinstalled", onAdded);
  }, [save]);
  // alerts are on, or can't work on this device: nothing left to do
  useEffect(() => {
    if (!finished) return;
    const t = setTimeout(() => void save(null), 0);
    return () => clearTimeout(t);
  }, [finished, save]);

  if (step === null || on === null || finished || (show === 3 && !checked)) return null;

  const total = on === "computer" ? 2 : 3;
  const main = "grid h-8 flex-1 place-items-center bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60";
  const words =
    show === 1
      ? { title: "Finish your profile", text: "Add a photo and a few words about you. Clients see them with your quotes." }
      : show === 2
        ? {
            title: "Add the app to your home screen",
            text: on === "iphone" ? (tried ? "Once it's added, open it from your home screen and sign in. You turn on alerts there." : "iPhones only allow alerts from the home screen app.") : "Open it in one tap, like any other app.",
          }
        : { title: "Turn on alerts", text: alerts === "blocked" ? "They're blocked. Allow notifications in your phone or browser settings." : "Know when a request comes in or a client accepts your quote." };

  return (
    <section aria-label="Set up" className="mt-4 bg-card p-3.5 text-card-text">
      <p className="text-[10px] font-medium uppercase text-card-muted">
        Set up · {show === 3 ? total : show} of {total}
      </p>
      <h2 className="pt-0.5 text-[13px] font-semibold text-card-heading">{words.title}</h2>
      <p className="pt-0.5 text-[11px] text-card-muted">{words.text}</p>
      {error && (
        <p role="alert" className="pt-1.5 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <div className="mt-2.5 flex gap-2">
        {show === 1 ? (
          <Link href="/shopper/profile/edit" className={main}>
            Finish profile
          </Link>
        ) : show === 2 ? (
          <button
            type="button"
            className={main}
            onClick={() => {
              setTried(true);
              void addIt("shopper", "/shopper");
            }}
          >
            Add app
          </button>
        ) : (
          alerts !== "blocked" && (
            <button
              type="button"
              disabled={busy}
              className={main}
              onClick={async () => {
                setBusy(true);
                await turnOn("shopper"); // once they're on, the card goes away
                setBusy(false);
              }}
            >
              Turn on
            </button>
          )
        )}
        <button
          type="button"
          disabled={busy}
          // on an iPhone in Safari there's nothing after this one
          onClick={() => save(show === 1 ? 2 : show === 2 && on === "android" ? 3 : null)}
          className="h-8 border border-card-accent px-5 text-[11px] font-semibold text-card-heading disabled:opacity-60"
        >
          {show === 2 && on === "android" && tried ? "Next" : "Skip"}
        </button>
      </div>
    </section>
  );
}
