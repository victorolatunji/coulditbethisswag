import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Runs before each page loads. It keeps your sign-in fresh: Supabase
// sign-ins expire after a while, and this quietly renews them so you stay
// signed in from page to page. Shopper pages send you to the shopper sign in
// first. Admin pages don't exist for anyone else: see below.
const ADMIN_SEEN = "swag-seen"; // this browser has been used for admin (it opens nothing by itself)

export async function proxy(request: NextRequest) {
  let response = NextResponse.next({ request });

  const supabase = createServerClient(
    process.env.NEXT_PUBLIC_SUPABASE_URL!,
    process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY!,
    {
      cookies: {
        getAll() {
          return request.cookies.getAll();
        },
        setAll(cookiesToSet) {
          cookiesToSet.forEach(({ name, value }) => request.cookies.set(name, value));
          response = NextResponse.next({ request });
          cookiesToSet.forEach(({ name, value, options }) => response.cookies.set(name, value, options));
        },
      },
    },
  );

  // checks the sign-in and renews it if needed (keep this line right here)
  const { data } = await supabase.auth.getClaims();

  const path = plain(request.nextUrl.pathname);
  const here = path + request.nextUrl.search;
  // go somewhere else, keeping a sign-in that was just renewed
  const go = (to: NextResponse) => {
    response.cookies.getAll().forEach((c) => to.cookies.set(c));
    return to;
  };
  const signIn = (page: string) => go(NextResponse.redirect(new URL(`${page}?next=${encodeURIComponent(here)}`, request.url)));

  // Admin: only for admins, and nobody else can tell it exists. They get the
  // same "Not here" as any wrong address. The way in is the normal sign in.
  // A browser an admin has used before is sent there when signed out.
  if (/^\/admin(?![^/.])/i.test(path)) {
    const known = request.cookies.has(ADMIN_SEEN);
    if (!data?.claims && known) return signIn("/login");
    if (data?.claims) {
      const { data: admin, error } = await supabase.rpc("is_admin");
      // no answer from the database: let a known browser through, the page checks again
      if (admin === true || (error && known)) {
        response.cookies.set(ADMIN_SEEN, "1", { path: "/admin", maxAge: 400 * 86400, httpOnly: true, sameSite: "lax", secure: request.nextUrl.protocol === "https:" });
        return response;
      }
    }
    return go(NextResponse.rewrite(new URL("/not-here", request.url), { request }));
  }

  // the shopper side: nothing to see before signing in, so go to its sign in
  const shopper = path === "/shopper" || path.startsWith("/shopper/"); // not /shoppers
  if (!data?.claims && shopper && path !== "/shopper/login" && path !== "/shopper/apply") return signIn("/shopper/login");

  // signed in already: the sign in page goes straight on to where you were headed
  const next = request.nextUrl.searchParams.get("next");
  if (data?.claims && path === "/login" && next?.startsWith("/") && !request.nextUrl.searchParams.has("error")) {
    const to = new URL(next, request.url);
    if (to.origin === request.nextUrl.origin && to.pathname !== "/login") return go(NextResponse.redirect(to));
  }

  return response;
}

// "/%61bc" is the same address as "/abc"
function plain(path: string) {
  try {
    return decodeURIComponent(path);
  } catch {
    return path;
  }
}

export const config = {
  // every page, but not our own images, icons or Next's own files. Browsers can
  // read this list, so no private address is ever named in it.
  matcher: ["/((?!_next/static|_next/image|api/version|icons/|favicon.ico|icon.svg|apple-icon|manifest.webmanifest|sw.js|(?:email/)?[^/]*\\.(?:png|jpg|jpeg|gif|webp|svg)$).*)"],
};
