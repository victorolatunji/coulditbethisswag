import type { Metadata } from "next";
import { NO_INDEX } from "@/lib/site";
import { APP_NAME } from "./nav";

// Private pages: kept out of search results, and only admins get this far
// (proxy.ts). It's also its own home screen app, with its own name and icon.
export const metadata: Metadata = {
  ...NO_INDEX,
  manifest: null, // not the client app's: the link below
  appleWebApp: { capable: true, title: APP_NAME, statusBarStyle: "default" },
  icons: { icon: { url: "/icons/black.svg", sizes: "any", type: "image/svg+xml" }, apple: { url: "/icons/silver-black-180", sizes: "180x180", type: "image/png" } },
};

// The load screen (app/layout.tsx) matches this app's near-black icon, and has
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
