"use client";

import { useSearchParams } from "next/navigation";
import { useState, useSyncExternalStore } from "react";
import { SIGNUP_NEXT } from "@/app/login/LoginForm";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";

// what each email link is for
const COPY: Record<string, { title: string; button: string }> = {
  signup: { title: "Confirm your email", button: "Confirm sign up" },
  email: { title: "Confirm your email", button: "Confirm sign up" },
  recovery: { title: "Reset your password", button: "Choose new password" },
  invite: { title: "Join CouldItBeThis", button: "Accept invite" },
  magiclink: { title: "Sign in", button: "Sign in" },
  email_change: { title: "Confirm your new email", button: "Confirm change" },
};

// where they were signing up from, saved on this device: the email's own link
// always says the main app
const readNext = () => {
  try {
    return localStorage.getItem(SIGNUP_NEXT) ?? "";
  } catch {
    return "";
  }
};

// One button that posts the link's token to /auth/confirm. Mail apps that
// scan links only open this page, so the one-time link stays unused.
export function ContinueForm() {
  const params = useSearchParams();
  const type = params.get("type") ?? "";
  const copy = COPY[type] ?? { title: "Continue", button: "Continue" };
  const [busy, setBusy] = useState(false);
  const saved = useSyncExternalStore(() => () => {}, readNext, () => "");
  const next = ((type === "signup" || type === "email") && saved) || (params.get("next") ?? "");

  return (
    <form method="post" action="/auth/confirm" onSubmit={() => setBusy(true)} className="px-4 pt-8 pb-10 md:mx-auto md:max-w-[400px] md:pt-14">
      <div className="flex justify-center pb-6">
        <WordmarkHorizontal width={160} />
      </div>
      <h1 className="font-display text-[17px] text-heading">{copy.title}</h1>
      <p className="mt-1 text-[12px] text-text">One more tap to finish.</p>
      <input type="hidden" name="token_hash" value={params.get("token_hash") ?? ""} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="next" value={next} />
      <button type="submit" disabled={busy} className="mt-5 h-9 w-full bg-accent text-[12px] font-semibold text-accent-text">
        {busy ? "One moment…" : copy.button}
      </button>
    </form>
  );
}
