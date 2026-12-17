import type { EmailOtpType } from "@supabase/supabase-js";
import { NextResponse, type NextRequest } from "next/server";
import { createClient } from "@/lib/supabase/server";

// The links in our emails land here.
// - "Confirm your email" (new account): confirms it, then sends you to the
//   sign-in page with an "Email confirmed" note, so you sign in yourself.
// - "Reset your password": signs you in and opens the new-password page.
export async function GET(request: NextRequest) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const tokenHash = searchParams.get("token_hash");
  const type = searchParams.get("type") as EmailOtpType | null;
  const signup = searchParams.get("flow") === "signup" || type === "signup" || type === "email";
  const nextParam = searchParams.get("next") ?? "/me";
  // only ever send people to a page on this site
  const next = nextParam.startsWith("/") && !nextParam.startsWith("//") ? nextParam : "/me";

  const supabase = await createClient();
  let ok = false;
  if (code) {
    ok = !(await supabase.auth.exchangeCodeForSession(code)).error;
  } else if (tokenHash && type) {
    ok = !(await supabase.auth.verifyOtp({ type, token_hash: tokenHash })).error;
  }

  if (!ok) return NextResponse.redirect(`${origin}/login?error=link`);

  if (signup) {
    await supabase.auth.signOut();
    return NextResponse.redirect(`${origin}/login?confirmed=1&next=${encodeURIComponent(next)}`);
  }
  return NextResponse.redirect(`${origin}${next}`);
}
