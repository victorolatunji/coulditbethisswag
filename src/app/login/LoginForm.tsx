"use client";

import { INFO_PAGES } from "@/lib/menu";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { Motto } from "@/components/brand/Motto";
import { WordmarkStacked } from "@/components/brand/Wordmark";
import { useInHomeApp } from "@/lib/home-screen";
import { MOTTOS } from "@/lib/motto";
import { createClient } from "@/lib/supabase/client";
import { useOnLeave } from "@/lib/use-on-leave";

const input =
  "h-8 w-full border border-line bg-transparent px-2.5 text-[12px] text-heading outline-none placeholder:text-text/60 focus:border-heading md:text-[11px]";
const label = "text-[10px] font-medium uppercase text-text";
const LINK_EXPIRED = "That link didn't work. Type your email, then";
const RESET_EXPIRED = "That link didn't work. Get a new one.";
const wrap = "px-4 pt-8 pb-10 md:mx-auto md:max-w-[400px] md:pt-12";

const EMAIL_OK = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
export const MIN_PASSWORD = 8;

type Mode = "in" | "up" | "forgot";

// Supabase's messages, in plain words
function friendly(code: string | undefined, message: string) {
  if (code === "over_email_send_rate_limit") return "Too many emails. Try again soon.";
  if (code === "user_already_exists" || code === "email_exists") return "This email already has an account. Sign in.";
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
// `shopper` is the same form for shoppers. Beside Sign in is Become a shopper
// (/shopper/apply); there, `apply` says to sign in or sign up to apply, with
// what the page says before (`intro`) and after (`outro`) it. It opens on sign
// in, because most people who apply are clients already.
export const RESET_SIDE = "swag-reset-side"; // which side asked for a new password
export const SIGNUP_NEXT = "swag-signup-next"; // where a new account goes once its email is confirmed
const TERMS = INFO_PAGES.find((p) => p.slug === "terms");

export function LoginForm({
  shopper = false,
  apply = false,
  intro,
  outro,
}: {
  shopper?: boolean;
  apply?: boolean;
  intro?: React.ReactNode;
  outro?: React.ReactNode;
}) {
  const router = useRouter();
  const params = useSearchParams();
  const fromApp = params.get("from") === "app"; // came from the main app's menu
  const applyPage = `/shopper/apply${fromApp ? "?from=app" : ""}`;
  const home = apply ? applyPage : shopper ? "/shopper" : "/me";
  const nextParam = params.get("next") ?? home;
  const next = /^\/(?![/\\])/.test(nextParam) ? nextParam : home;

  const badReset = params.get("error") === "reset"; // back from a reset link that didn't work
  const [mode, setMode] = useState<Mode>(badReset ? "forgot" : params.get("mode") === "up" && !shopper ? "up" : "in");
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(
    badReset ? RESET_EXPIRED : params.get("error") === "link" ? LINK_EXPIRED : "",
  );
  const [sentTo, setSentTo] = useState<{ email: string; why: "confirm" | "reset" } | null>(null);
  const [notice, setNotice] = useState(params.get("confirmed") === "1" ? "Email confirmed. Sign in." : "");
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  useOnLeave(() => setPassword("")); // never keep a typed password around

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
      return fail(`Use at least ${MIN_PASSWORD} characters.`, "password");

    setBusy(true);
    setNotice("");
    const supabase = createClient();

    if (mode === "forgot") {
      // remember which side asked, so the new-password page returns there
      // (after a link that didn't work, that's already saved)
      if (!badReset) try {
        localStorage.setItem(RESET_SIDE, shopper ? "shopper" : "client");
      } catch {}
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
        // not confirmed yet: show the check-your-email screen, with a resend
        if (error.code === "email_not_confirmed") return setSentTo({ email: mail, why: "confirm" });
        if (error.code === "invalid_credentials") return fail("Wrong email or password. Try again.", "password");
        // not the password's fault: keep what they typed
        if (error.code === "over_request_rate_limit" || error.status === 429) return setError("Too many tries. Wait a minute.");
        if (error.name === "AuthRetryableFetchError" && !error.status) return setError("No connection. Try again.");
        return setError("Couldn't sign you in. Try again soon.");
      }
      router.replace(next);
      router.refresh();
      return;
    }

    try {
      if (apply) localStorage.setItem(SIGNUP_NEXT, next);
      else localStorage.removeItem(SIGNUP_NEXT);
    } catch {}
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
      setNotice("Account created. Sign in.");
      return;
    }
    // Supabase doesn't say so, but no identities means the email already has an
    // account and nothing was sent
    if (data.user?.identities?.length === 0) {
      setMode("in");
      setPassword("");
      setNotice("You already have an account. Sign in.");
      return;
    }
    setSentTo({ email: mail, why: "confirm" });
  }

  // an email link that didn't work: send a fresh sign up link to the email typed
  const linkExpired = error === LINK_EXPIRED;
  async function newLink() {
    const mail = email.trim();
    if (!EMAIL_OK.test(mail)) return emailRef.current?.focus();
    await createClient().auth.resend({
      type: "signup",
      email: mail,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm?flow=signup&next=${encodeURIComponent(next)}` },
    });
    setError("");
    setResent("sent");
    setSentTo({ email: mail, why: "confirm" });
  }

  // send the confirm link again (Supabase allows one about every minute)
  const [resent, setResent] = useState<"" | "sending" | "sent" | "wait">("");
  async function resend() {
    if (!sentTo || resent === "sending") return;
    setResent("sending");
    const { error } = await createClient().auth.resend({
      type: "signup",
      email: sentTo.email,
      options: { emailRedirectTo: `${window.location.origin}/auth/confirm?flow=signup&next=${encodeURIComponent(next)}` },
    });
    setResent(error ? "wait" : "sent");
  }

  // the brand on top: wordmark, plus a small SHOPPERS tag on the shopper side
  const brand = (
    <div className="flex flex-col items-center pb-5">
      <WordmarkStacked width={116} />
      {shopper && (
        <span className="mt-1.5 border border-line px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-heading">Shoppers</span>
      )}
      <p className="mt-2 text-[11px] text-text">
        <Motto>{MOTTOS[shopper ? "shopper" : "client"][0]}</Motto>
      </p>
    </div>
  );

  if (sentTo) {
    return (
      <div className={wrap}>
        {brand}
        <h1 className="font-display text-[14px] text-heading">Check your email</h1>
        <p className="mt-1 text-[11px] text-text">
          {sentTo.why === "reset" ? (
            <>
              If <b className="text-heading">{sentTo.email}</b> has an account, a reset link is on its way.
            </>
          ) : (
            <>
              Tap the link sent to <b className="text-heading">{sentTo.email}</b> to finish signing up.
            </>
          )}
        </p>
        <p className="mt-2 text-[11px] text-text">Can&apos;t see it? Check your spam or junk folder.</p>
        {inboxFor(sentTo.email) && (
          <a
            href={inboxFor(sentTo.email)!}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-5 flex h-9 w-full items-center justify-center bg-accent text-[11px] font-semibold text-accent-text"
          >
            Open inbox
          </a>
        )}
        {sentTo.why === "confirm" && (
          <p className="mt-4 text-[11px] text-text">
            {resent === "sent" ? (
              "Sent again. Check spam too."
            ) : resent === "wait" ? (
              "Wait a minute, then try again."
            ) : (
              <>
                No email?{" "}
                <button type="button" onClick={resend} disabled={resent === "sending"} className="font-semibold text-heading underline">
                  {resent === "sending" ? "Sending…" : "Send it again"}
                </button>
              </>
            )}
          </p>
        )}
        <button
          type="button"
          onClick={() => {
            setSentTo(null);
            setResent("");
            switchTo("in");
          }}
          className="mt-5 h-9 w-full border border-heading text-[11px] font-semibold text-heading"
        >
          Back to sign in
        </button>
      </div>
    );
  }

  return (
    <div className={wrap}>
      {shopper && fromApp && <BackToApp />}
      {brand}

      {/* Sign in / Sign up as square tabs (shoppers only sign in) */}
      {mode === "forgot" ? (
        <>
          <h1 className="font-display text-[14px] text-heading">Reset password</h1>
          <p className="mt-0.5 text-[11px] text-text">We&apos;ll email you a link.</p>
        </>
      ) : shopper ? (
        <nav className="grid grid-cols-2 border border-line">
          {(
            [
              [fromApp ? `/shopper/login?from=app&next=${encodeURIComponent(applyPage)}` : "/shopper/login", "Sign in", !apply],
              [applyPage, "Become a shopper", apply],
            ] as const
          ).map(([href, l, on]) => (
            <Link
              key={l}
              href={href}
              aria-current={on ? "page" : undefined}
              className={`grid h-9 place-items-center text-[11px] font-semibold ${on ? "bg-accent text-accent-text" : "text-heading"}`}
            >
              {l}
            </Link>
          ))}
        </nav>
      ) : (
        <nav className="grid grid-cols-2 border border-line">
          {(
            [
              ["in", "Sign in"],
              ["up", "Sign up"],
            ] as const
          ).map(([m, l]) => (
            <button
              key={m}
              type="button"
              onClick={() => switchTo(m)}
              aria-pressed={mode === m}
              className={`h-9 text-[11px] font-semibold ${mode === m ? "bg-accent text-accent-text" : "text-heading"}`}
            >
              {l}
            </button>
          ))}
        </nav>
      )}

      {notice && mode === "in" && (
        <p role="status" className="mt-3 border-l-2 border-heading bg-card px-3 py-2 text-[11px] font-semibold text-card-heading">
          {notice}
        </p>
      )}

      {mode !== "forgot" && intro}
      {apply && mode !== "forgot" && (
        <div className="mt-5">
          <h2 className="text-[12px] font-semibold text-heading">{mode === "in" ? "Sign in to apply" : "Create an account to apply"}</h2>
          <p className="mt-0.5 text-[11px] text-text">
            {mode === "in" ? "New to CouldItBeThis?" : "Already use CouldItBeThis?"}{" "}
            <button type="button" onClick={() => switchTo(mode === "in" ? "up" : "in")} className="py-1 font-semibold text-heading underline underline-offset-2">
              {mode === "in" ? "Create an account" : "Sign in"}
            </button>
          </p>
        </div>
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
            <div className="flex items-baseline justify-between">
              <label htmlFor="password" className={label}>
                Password
              </label>
              {mode === "in" ? (
                <button type="button" onClick={() => switchTo("forgot")} className="text-[11px] font-medium text-text underline underline-offset-2 hover:text-heading">
                  Forgot?
                </button>
              ) : (
                <span className="text-[10px] text-text/70">{MIN_PASSWORD}+ characters</span>
              )}
            </div>
            <PasswordInput
              id="password"
              inputRef={passwordRef}
              value={password}
              onChange={setPassword}
              autoComplete={mode === "in" ? "current-password" : "new-password"}
            />
          </div>
        )}

        {error && (
          <p role="alert" className="text-[11px] text-down">
            {error}
            {linkExpired && (
              <>
                {" "}
                <button type="button" onClick={newLink} className="font-semibold text-heading underline">
                  send a new link
                </button>
              </>
            )}
          </p>
        )}

        <button type="submit" disabled={busy} className="h-9 w-full bg-accent text-[11px] font-semibold text-accent-text disabled:opacity-60">
          {busy ? "One moment…" : mode === "in" ? "Sign in" : mode === "up" ? "Create account" : "Send link"}
        </button>
        {mode === "forgot" && (
          <button type="button" onClick={() => switchTo("in")} className="h-9 w-full border border-heading text-[11px] font-semibold text-heading">
            Back to sign in
          </button>
        )}
      </form>

      {shopper ? (
        // the shopper sign in opens nothing in the main app: the
        // terms unfold in place
        <details className="mt-4 text-center text-[10px] text-text/60">
          <summary className="cursor-pointer list-none [&::-webkit-details-marker]:hidden">
            By continuing you agree to our <span className="underline underline-offset-2">terms</span>.
          </summary>
          <p className="pt-2">{TERMS?.points.join(" ")}</p>
        </details>
      ) : (
        <p className="mt-4 text-center text-[10px] text-text/60">
          By continuing you agree to our{" "}
          <Link href="/info/terms" className="underline underline-offset-2">
            terms
          </Link>
          .
        </p>
      )}
      {mode !== "forgot" && outro}
    </div>
  );
}

// The way back for someone who opened Become a shopper inside the main app on
// their phone: there are no tabs there. On the web it's a tab they can close,
// so nothing links the two sides.
export function BackToApp() {
  if (!useInHomeApp()) return null;
  return (
    <Link href="/" className="-mt-4 mb-4 inline-flex h-8 items-center text-[11px] font-semibold text-heading">
      ‹&nbsp;Back to CouldItBeThis
    </Link>
  );
}

// the web inbox for common email providers, so "Open inbox" lands in the right place
function inboxFor(email: string): string | null {
  const d = email.split("@")[1]?.toLowerCase() ?? "";
  if (d === "gmail.com" || d === "googlemail.com") return "https://mail.google.com/mail/u/0/#inbox";
  if (/^(outlook|hotmail|live|msn)\./.test(d)) return "https://outlook.live.com/mail/0/inbox";
  if (/^yahoo\./.test(d) || d === "ymail.com") return "https://mail.yahoo.com";
  if (d === "icloud.com" || d === "me.com" || d === "mac.com") return "https://www.icloud.com/mail";
  if (d === "proton.me" || d === "protonmail.com") return "https://mail.proton.me";
  if (d === "aol.com") return "https://mail.aol.com";
  return null;
}
