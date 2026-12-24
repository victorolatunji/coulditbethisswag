import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// The links in our emails land on /auth/continue, which shows one button.
// Tapping it posts here, so mail apps that open links to scan them (Outlook,
// Gmail) can't use up the one-time link before the person does.
// - "Confirm your email" (new account): confirms it, then sends you to the
//   sign-in page with an "Email confirmed" note, so you sign in yourself.
// - "Reset your password" / invite: signs you in and opens the new-password page.
// - Sign in link / change email: signs you in and opens the page in `next`.

const RESET = "/reset-password"; // an old reset link goes back to "Reset password"

// only ever send people to a page on this site
function safeNext(value: string | null) {
  const v = value ?? "/me";
  return v.startsWith("/") && !v.startsWith("//") ? v : "/me";
}

async function finish(origin: string, ok: boolean, signup: boolean, next: string, supabase: Awaited<ReturnType<typeof createClient>>) {
  // 303 so a form post turns into a normal page load
  if (!ok) return NextResponse.redirect(`${origin}/login?error=${next === RESET ? "reset" : "link"}`, 303);
  if (signup) {
    await supabase.auth.signOut();
    // applying to be a shopper: back to the shopper side
    return NextResponse.redirect(`${origin}${next.startsWith("/shopper/") ? "/shopper" : ""}/login?confirmed=1&next=${encodeURIComponent(next)}`, 303);
  }
  return NextResponse.redirect(`${origin}${next}`, 303);
}

// Older links (code from the same browser, or a token link opened directly)
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type");
  const next = safeNext(searchParams.get("next"));

  // a token link: show the button page first instead of using it up here
  if (!code && tokenHash && type) {
    const url = new URL("/auth/continue", origin);
    url.search = new URLSearchParams({ token_hash: tokenHash, type, next }).toString();
    return NextResponse.redirect(url);
  }

  const supabase = await createClient();
  const ok = !!code && !(await supabase.auth.exchangeCodeForSession(code)).error;
  return finish(origin, ok, searchParams.get("flow") === "signup", next, supabase);
}

// The button on /auth/continue
export async function POST(request: NextRequest) {
  const { origin } = new URL(request.url);
  const form = await request.formData();
  const tokenHash = String(form.get("token_hash") ?? "");
  const type = String(form.get("type") ?? "") as EmailOtpType;
  const next = type === "recovery" ? RESET : safeNext(form.get("next") as string | null);

  const supabase = await createClient();
  const ok = !!tokenHash && !!type && !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  return finish(origin, ok, type === "signup" || type === "email", next, supabase);
}
