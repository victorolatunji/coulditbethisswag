import type { Metadata } from "next";
import { NO_INDEX, SHOPPER_APP_NAME } from "@/lib/site";

// Private or account pages: kept out of search results.
// It's also its own home screen app, with its own name and icon.
export const metadata: Metadata = {
  ...NO_INDEX,
  manifest: "/shopper.webmanifest",
  appleWebApp: { capable: true, title: SHOPPER_APP_NAME, statusBarStyle: "black-translucent" },
  icons: { icon: "/icon.svg", apple: { url: "/icons/shopper-180", sizes: "180x180", type: "image/png" } },
};

export default function Layout({ children }: { children: React.ReactNode }) {
  return children;
}
