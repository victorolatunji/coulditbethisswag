"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useState, useSyncExternalStore } from "react";
import { addIt, holdAsks, inHomeApp, phoneKind } from "@/lib/home-screen";
import { checkState, getState, subscribe, turnOn } from "@/lib/push";
import { createClient } from "@/lib/supabase/client";

type Device = "app" | "iphone" | "android" | "computer";
const device = (): Device => (inHomeApp() ? "app" : (phoneKind() ?? "computer"));

const button = "h-7 flex-none bg-card-accent px-3 text-[11px] font-semibold text-card-accent-text disabled:opacity-60";

// A new shopper's to-do list, on their Home. Each line ticks itself, and the
// list goes away once all are done. What's saved on the shopper card
// (setup_step), so every device knows: 1 app not added yet, 2 app added,
// 3 alerts on too, null all done. The rest is read from their profile, and
// the bank line (`bank`, null where payments aren't set up) from Stripe.
export function SetupCard({ id, saved, bank, profileDone }: { id: string; saved: number | null; bank: "none" | "started" | "done" | null; profileDone: boolean }) {
  const router = useRouter();
  const on = useSyncExternalStore<Device | null>(() => () => {}, device, () => null);
  const alerts = useSyncExternalStore(subscribe, getState, () => null);
  const [checked, setChecked] = useState(false); // looked at how alerts are on this device
  const [step, setStep] = useState<number | null>(saved);
  const [busy, setBusy] = useState(false);

  const save = useCallback(
    async (next: number | null) => {
      const { error } = await createClient().from("shoppers").update({ setup_step: next }).eq("id", id);
      if (error) return; // the next visit tries again
      setStep(next);
      if (next === null) router.refresh();
    },
    [id, router],
  );

  const appDone = on === "app" || (step ?? 3) >= 2;
  // an app that can't have alerts has nothing to turn on
  const alertsDone = (step ?? 3) >= 3 || (checked && (alerts === "on" || (alerts === null && on === "app")));

  // keep what's done, one way only
  const now = appDone ? (alertsDone ? (profileDone ? null : 3) : 2) : 1;
  useEffect(() => {
    if (on === null || step === null || now === step) return;
    const t = setTimeout(() => void save(now), 0);
    return () => clearTimeout(t);
  }, [on, step, now, save]);

  // the usual pop-ups ask for the same things: they wait
  const settingUp = step !== null;
  useEffect(() => {
    if (!settingUp) return;
    holdAsks(true);
    return () => holdAsks(false);
  }, [settingUp]);
  useEffect(() => {
    checkState("shopper").finally(() => setChecked(true));
  }, []);
  // Android: added from the browser's own box
  useEffect(() => {
    if (step !== 1) return;
    const added = () => void save(2);
    window.addEventListener("appinstalled", added);
    return () => window.removeEventListener("appinstalled", added);
  }, [step, save]);

  const bankLeft = bank === "none" || bank === "started";
  if (on === null || ((step === null || now === null) && !bankLeft)) return null;

  const todo: { label: string; done: boolean; note?: string; action?: React.ReactNode }[] = [
    { label: "Pick a username", done: true }, // asked before anything else
    {
      label: "Add your photo and bio",
      done: profileDone,
      action: (
        <Link href="/shopper/profile/edit" className={`${button} grid place-items-center`}>
          Add
        </Link>
      ),
    },
    {
      label: "Add the app to your home screen",
      done: appDone,
      note: on === "computer" ? "On your phone" : undefined,
      action: (
        <button type="button" className={button} onClick={() => void addIt("shopper", "/shopper")}>
          Add
        </button>
      ),
    },
    {
      label: "Turn on alerts",
      done: alertsDone,
      note: on === "iphone" ? "In the app" : !checked ? " " : alerts === "blocked" ? "Blocked in settings" : alerts === null ? "On your phone" : undefined,
      action: (
        <button
          type="button"
          disabled={busy}
          className={button}
          onClick={async () => {
            setBusy(true);
            await turnOn("shopper");
            setBusy(false);
          }}
        >
          Turn on
        </button>
      ),
    },
    ...(bank
      ? [
          {
            label: "Add your bank details and ID",
            done: !bankLeft,
            action: (
              <Link href="/shopper/profile/paid" className={`${button} grid place-items-center`}>
                {bank === "started" ? "Finish" : "Add"}
              </Link>
            ),
          },
        ]
      : []),
  ];

  return (
    <section aria-label="To do" className="mt-4 bg-card px-3.5 py-2.5 text-card-text">
      <h2 className="flex justify-between text-[10px] font-medium uppercase text-card-muted">
        To do
        <span>
          {todo.filter((t) => t.done).length} of {todo.length}
        </span>
      </h2>
      <ul className="mt-1 divide-y divide-card-muted/15">
        {todo.map((t) => (
          <li key={t.label} className="flex min-h-10 items-center gap-2.5 py-1.5 text-[11px]">
            <span
              role="img"
              aria-label={t.done ? "Done" : "To do"}
              className={`grid size-4 flex-none place-items-center border border-card-accent text-[10px] font-bold leading-none ${t.done ? "bg-card-accent text-card-accent-text" : ""}`}
            >
              {t.done && "✓"}
            </span>
            <span className={`min-w-0 flex-1 ${t.done ? "text-card-muted" : "font-semibold text-card-heading"}`}>{t.label}</span>
            {!t.done && (t.note ? <span className="flex-none text-[11px] text-card-muted">{t.note}</span> : t.action)}
          </li>
        ))}
      </ul>
    </section>
  );
}
