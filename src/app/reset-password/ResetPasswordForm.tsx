"use client";

import Link from "next/link";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";
import { useRouter } from "next/navigation";
import { useRef, useState, useSyncExternalStore } from "react";
import { MIN_PASSWORD, PasswordInput, RESET_SIDE } from "@/app/login/LoginForm";
import { createClient } from "@/lib/supabase/client";
import { useOnLeave } from "@/lib/use-on-leave";

// Type the new password twice. If they don't match, or it's too short,
// the boxes clear so you can try again.
// the side that asked for the link (saved on this device by the sign in form)
const readSide = () => {
  try {
    return localStorage.getItem(RESET_SIDE) ?? "client";
  } catch {
    return "client";
  }
};

export function ResetPasswordForm() {
  const side = useSyncExternalStore(() => () => {}, readSide, () => "client");
  const router = useRouter();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const firstRef = useRef<HTMLInputElement>(null);
  useOnLeave(() => {
    setPassword("");
    setAgain("");
  });

  function fail(message: string) {
    setError(message);
    setPassword("");
    setAgain("");
    firstRef.current?.focus();
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    if (password.length < MIN_PASSWORD) return fail(`Your password needs at least ${MIN_PASSWORD} characters.`);
    if (password !== again) return fail("The two passwords don't match. Try again.");

    setBusy(true);
    const { error } = await createClient().auth.updateUser({ password });
    setBusy(false);
    if (error) {
      if (error.code === "same_password") return fail("Choose a password you haven't used before.");
      if (error.code === "weak_password") return fail(error.message);
      return setError("This link expired. Ask for a new one.");
    }
    router.replace(side === "admin" ? "/admin" : side === "shopper" ? "/shopper" : "/me"); // back to the side that asked
    router.refresh();
  }

  return (
    <div className="px-4 pt-8 md:mx-auto md:max-w-[400px] md:pt-16">
      <div className="flex justify-center pb-6">
        <WordmarkHorizontal width={220} />
      </div>
      <h1 className="font-display text-[17px] text-heading">Choose a new password</h1>
      <form onSubmit={submit} noValidate className="mt-4 space-y-3">
        <div>
          <label htmlFor="new-password" className="text-[10px] font-medium uppercase text-text">
            New password
          </label>
          <PasswordInput id="new-password" inputRef={firstRef} value={password} onChange={setPassword} autoComplete="new-password" />
          <p className="pt-1 text-[10px] text-text/70">At least {MIN_PASSWORD} characters.</p>
        </div>
        <div>
          <label htmlFor="new-password-again" className="text-[10px] font-medium uppercase text-text">
            Type it again
          </label>
          <PasswordInput id="new-password-again" value={again} onChange={setAgain} autoComplete="new-password" />
        </div>
        {error && (
          <p role="alert" className="text-[11px] text-down">
            {error}
          </p>
        )}
        <button type="submit" disabled={busy} className="h-9 w-full bg-accent text-[12px] font-semibold text-accent-text disabled:opacity-60">
          {busy ? "One moment…" : "Save new password"}
        </button>
      </form>
      <p className="mt-5 text-center text-[12px] text-text">
        <Link href={side === "admin" ? "/admin/login" : side === "shopper" ? "/shopper/login" : "/login"} className="font-semibold text-heading underline underline-offset-2">
          Back to sign in
        </Link>
      </p>
    </div>
  );
}
