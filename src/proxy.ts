import { createServerClient } from "@supabase/ssr";
import { NextResponse, type NextRequest } from "next/server";

// Runs before each page loads. It keeps your sign-in fresh: Supabase
// sign-ins expire after a while, and this quietly renews them so you stay
// signed in from page to page. Shopper pages send you to the shopper sign in first.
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

  // the shopper side: nothing to see before signing in, so go to its sign in
  const path = request.nextUrl.pathname;
  // the same for the admin side
  const under = (root: string) => path === root || path.startsWith(`${root}/`); // not /shoppers
  const side = under("/shopper") ? "/shopper" : under("/admin") ? "/admin" : null;
  // (the admin demo, ADMIN_DEMO=1, lets anyone look around with sample data)
  const demo = side === "/admin" && process.env.ADMIN_DEMO === "1";
  if (!data?.claims && side && !demo && path !== `${side}/login`) {
    const url = request.nextUrl.clone();
    url.pathname = `${side}/login`;
    url.search = `?next=${encodeURIComponent(path + request.nextUrl.search)}`;
    return NextResponse.redirect(url);
  }

  return response;
}

export const config = {
  // every page, but not images, icons or Next's own files
  matcher: ["/((?!_next/static|_next/image|icons/|favicon.ico|icon.svg|apple-icon|manifest.webmanifest|.*\\.(?:png|jpg|jpeg|gif|webp|svg)$).*)"],
};
