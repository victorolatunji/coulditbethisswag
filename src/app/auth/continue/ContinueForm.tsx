"use client";

import { useSearchParams } from "next/navigation";
import { useState } from "react";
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

// One button that posts the link's token to /auth/confirm. Mail apps that
// scan links only open this page, so the one-time link stays unused.
export function ContinueForm() {
  const params = useSearchParams();
  const type = params.get("type") ?? "";
  const copy = COPY[type] ?? { title: "Continue", button: "Continue" };
  const [busy, setBusy] = useState(false);

  return (
    <form method="post" action="/auth/confirm" onSubmit={() => setBusy(true)} className="px-4 pt-8 pb-10 md:mx-auto md:max-w-[400px] md:pt-14">
      <div className="flex justify-center pb-6">
        <WordmarkHorizontal width={220} />
      </div>
      <h1 className="font-display text-[22px] text-heading">{copy.title}</h1>
      <p className="mt-1 text-[13px] text-text">One more tap to finish.</p>
      <input type="hidden" name="token_hash" value={params.get("token_hash") ?? ""} />
      <input type="hidden" name="type" value={type} />
      <input type="hidden" name="next" value={params.get("next") ?? ""} />
      <button type="submit" disabled={busy} className="mt-5 h-10 w-full bg-accent text-[13px] font-semibold text-accent-text">
        {busy ? "One moment…" : copy.button}
      </button>
    </form>
  );
}
