import type { Metadata } from "next";
import { NO_INDEX } from "@/lib/site";
import { APP_NAME } from "./nav";

// Private pages: kept out of search results, and only admins get this far
// (proxy.ts). It's also its own home screen app, with its own name.
export const metadata: Metadata = {
  ...NO_INDEX,
  manifest: null, // not the client app's: the link below
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
};

// The load screen (app/layout.tsx) is near-black on this side, and has
// no motto: those are for clients and shoppers.
const LOAD_SCREEN = ".swag-splash{background:#0E0F1A}.swag-splash-motto{display:none}";

export default function Layout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {/* use-credentials: the browser must show it's an admin asking */}
      <link rel="manifest" href="/admin/app.webmanifest" crossOrigin="use-credentials" />
      <style href="own-load-screen" precedence="high">
        {LOAD_SCREEN}
      </style>
      {children}
    </>
  );
}
