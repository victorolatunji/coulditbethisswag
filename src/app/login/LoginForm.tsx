"use client";

import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const input =
  "h-10 w-full border border-line bg-transparent px-3 text-[16px] text-heading outline-none placeholder:text-text/60 focus:border-heading md:text-[13px]";
const label = "text-[11px] font-medium uppercase text-text";
const textLink = "font-semibold text-heading underline underline-offset-2";

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;

type Mode = "in" | "up" | "forgot";

// Supabase's messages, in plain words
function friendly(code: string | undefined, message: string) {
  if (code === "over_email_send_rate_limit") return "Too many emails sent for now. Wait a little, then try again.";
  if (code === "user_already_exists" || code === "email_exists") return "There's already an account with this email. Sign in instead.";
  return message;
}

// eye = show the password; eye with a line through = hide it again
function EyeIcon({ off }: { off: boolean }) {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="square" aria-hidden="true">
      <path d="M2 12s3.6-7 10-7 10 7 10 7-3.6 7-10 7S2 12 2 12Z" />
      <circle cx="12" cy="12" r="3" />
      {off && <path d="M3 3l18 18" />}
    </svg>
  );
}

// A password box with an eye button on the right to show or hide it.
export function PasswordInput({
  value,
  onChange,
  autoComplete,
  inputRef,
  id,
}: {
  value: string;
  onChange: (v: string) => void;
  autoComplete: string;
  inputRef?: React.Ref<HTMLInputElement>;
  id: string;
}) {
  const [show, setShow] = useState(false);
  return (
    <div className="relative mt-1">
      <input
        id={id}
        ref={inputRef}
        type={show ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        autoComplete={autoComplete}
        className={`${input} pr-11`}
      />
      <button
        type="button"
        onClick={() => setShow(!show)}
        aria-label={show ? "Hide password" : "Show password"}
        aria-pressed={show}
        className="absolute inset-y-0 right-0 grid w-11 place-items-center text-text hover:text-heading"
      >
        <EyeIcon off={show} />
      </button>
    </div>
  );
}

// Sign in, create an account, or get a reset-password email.
// If something's wrong, the box with the problem is cleared and focused,
// so you can type it again straight away.
// `shopper` is the same form for shoppers: no sign up (shoppers apply and
// are vetted first), and it goes to the shopper dashboard.
export function LoginForm({ shopper = false }: { shopper?: boolean }) {
  const router = useRouter();
  const params = useSearchParams();
  const home = shopper ? "/shopper" : "/me";
  const nextParam = params.get("next") ?? home;
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : home;

  const [mode, setMode] = useState<Mode>(params.get("mode") === "up" && !shopper ? "up" : "in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    params.get("error") === "link" ? "That link has expired or was already used. Try again below." : "",
  );
  const [sentTo, setSentTo] = useState<{ email: string; why: "confirm" | "reset" } | null>(null);
  const [notice, setNotice] = useState(params.get("confirmed") === "1" ? "Email confirmed. Sign in to continue." : "");
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  function switchTo(m: Mode) {
    setMode(m);
    setError("");
    setNotice("");
    setPassword("");
  }

  // show the problem, clear the box it's about, and put the cursor there
  function fail(message: string, field: "email" | "password") {
    setError(message);
    if (field === "email") {
      setEmail("");
      emailRef.current?.focus();
    } else {
      setPassword("");
      passwordRef.current?.focus();
    }
  }

  async function submit(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const mail = email.trim();

    // check the boxes first
    if (!EMAIL_OK.test(mail)) return fail("Enter a valid email address.", "email");
    if (mode !== "forgot" && !password) return fail("Enter your password.", "password");
    if (mode === "up" && password.length < MIN_PASSWORD)
      return fail(`Your password needs at least ${MIN_PASSWORD} characters.`, "password");

    setBusy(true);
    setNotice("");
    const supabase = createClient();

    if (mode === "forgot") {
      const { error } = await supabase.auth.resetPasswordForEmail(mail, {
        redirectTo: `${window.location.origin}/auth/confirm?next=/reset-password`,
      });
      setBusy(false);
      if (error) return setError(friendly(error.code, error.message));
      setSentTo({ email: mail, why: "reset" });
      return;
    }

    if (mode === "in") {
      const { error } = await supabase.auth.signInWithPassword({ email: mail, password });
      setBusy(false);
      if (error) {
        if (error.code === "email_not_confirmed") return setError("Confirm your email first: open the link we sent you.");
        return fail("Wrong email or password. Try again.", "password");
      }
      router.replace(next);
      router.refresh();
      return;
    }

    const { data, error } = await supabase.auth.signUp({
      email: mail,
      password,
      options: {
        data: { name: name.trim() || undefined },
        emailRedirectTo: `${window.location.origin}/auth/confirm?flow=signup&next=${encodeURIComponent(next)}`,
      },
    });
    setBusy(false);
    if (error) {
      if (error.code === "weak_password") return fail(error.message, "password");
      return setError(friendly(error.code, error.message));
    }
    // no confirm email needed (turned off in Supabase): the account is
    // ready, so go to Sign in with the email filled in
    if (data.session) {
      await supabase.auth.signOut();
      setMode("in");
      setPassword("");
      setNotice("Account created. Sign in to continue.");
      return;
    }
    setSentTo({ email: mail, why: "confirm" });
  }

  if (sentTo) {
    return (
      <div className="px-4 pt-8 md:mx-auto md:max-w-[400px] md:pt-16">
        <h1 className="font-display text-[22px] text-heading">Check your email</h1>
        <p className="mt-1 text-[13px] text-text">
          We sent a link to <b className="text-heading">{sentTo.email}</b>.{" "}
          {sentTo.why === "confirm"
            ? "Open it on this device to finish creating your account."
            : "Open it on this device to choose a new password."}
        </p>
        <button
          type="button"
          onClick={() => {
            setSentTo(null);
            switchTo("in");
          }}
          className="mt-5 h-10 border border-line px-4 text-[13px] font-medium text-heading"
        >
          Back to sign in
        </button>
      </div>
    );
  }

  const title = mode === "in" ? (shopper ? "Shopper sign in" : "Sign in") : mode === "up" ? "Create account" : "Forgot password";

  return (
    <div className="px-4 pt-8 md:mx-auto md:max-w-[400px] md:pt-16">
      <h1 className="font-display text-[22px] text-heading">{title}</h1>
      {notice && mode === "in" && (
        <p role="status" className="mt-3 bg-card px-3 py-2 text-[12.5px] font-semibold text-card-heading">
          {notice}
        </p>
      )}
      {mode === "forgot" && (
        <p className="mt-1 text-[13px] text-text">Enter your email and we&apos;ll send you a link to choose a new password.</p>
      )}

      <form onSubmit={submit} noValidate className="mt-4 space-y-3">
        {mode === "up" && (
          <div>
            <label htmlFor="name" className={label}>
              Name
            </label>
            <input id="name" value={name} onChange={(e) => setName(e.target.value)} autoComplete="name" maxLength={60} className={`${input} mt-1`} />
          </div>
        )}
        <div>
          <label htmlFor="email" className={label}>
            Email
          </label>
          <input
            id="email"
            ref={emailRef}
            type="email"
            inputMode="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            autoComplete="email"
            className={`${input} mt-1`}
          />
        </div>
        {mode !== "forgot" && (
          <div>
            <label htmlFor="password" className={label}>
              Password
            </label>
            <PasswordInput
              id="password"
              inputRef={passwordRef}
              value={password}
              onChange={setPassword}
              autoComplete={mode === "in" ? "current-password" : "new-password"}
            />
            {mode === "up" && <p className="pt-1 text-[11px] text-text/70">At least {MIN_PASSWORD} characters.</p>}
          </div>
        )}

        {error && (
          <p role="alert" className="text-[12px] text-down">
            {error}
          </p>
        )}

        <button type="submit" disabled={busy} className="h-10 w-full bg-accent text-[13px] font-semibold text-accent-text disabled:opacity-60">
          {busy ? "One moment…" : mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Send reset link"}
        </button>
        {mode === "in" && (
          <div className="text-center">
            <button type="button" onClick={() => switchTo("forgot")} className="text-[12.5px] font-medium text-text underline underline-offset-2 hover:text-heading">
              Forgot password?
            </button>
          </div>
        )}
      </form>

      {/* switch between sign in and sign up */}
      <p className="mt-6 border-t border-line pt-5 text-center text-[12.5px] text-text">
        {mode === "in" && shopper ? (
          <>
            Want to shop for clients?{" "}
            <Link href="/info/become-a-shopper" className={textLink}>
              Apply to become a shopper
            </Link>
          </>
        ) : mode === "in" ? (
          <>
            Don&apos;t have an account?{" "}
            <button type="button" onClick={() => switchTo("up")} className={textLink}>
              Sign up
            </button>
          </>
        ) : mode === "up" ? (
          <>
            Already have an account?{" "}
            <button type="button" onClick={() => switchTo("in")} className={textLink}>
              Sign in
            </button>
          </>
        ) : (
          <button type="button" onClick={() => switchTo("in")} className={textLink}>
            Back to sign in
          </button>
        )}
      </p>
      <p className="mt-3 text-center text-[11px] text-text/60">
        By continuing you agree to our{" "}
        <Link href="/info/terms" className="underline underline-offset-2">
          terms
        </Link>
        .
      </p>
    </div>
  );
}
