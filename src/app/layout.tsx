import type { Metadata, Viewport } from "next";
import { Anton, Inter } from "next/font/google";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";
import "./globals.css";

const anton = Anton({
  weight: "400",
  subsets: ["latin"],
  variable: "--font-anton",
  display: "swap",
});

const inter = Inter({
  subsets: ["latin"],
  variable: "--font-inter",
  display: "swap",
});

export const metadata: Metadata = {
  title: {
    default: "CouldItBeThisSWAG",
    template: "%s · CouldItBeThisSWAG",
  },
  description:
    "You name it, we find it. Vetted personal shoppers source, authenticate and deliver luxury, streetwear, rare collabs and sports pieces worldwide.",
  applicationName: "CouldItBeThisSWAG",
  appleWebApp: {
    capable: true,
    title: "CouldItBeThis", // the name under the home screen icon (iPhone cuts longer ones)
    statusBarStyle: "black-translucent",
  },
};

// Browser bar colour follows the device's light/dark setting.
export const viewport: Viewport = {
  themeColor: [
    { media: "(prefers-color-scheme: light)", color: "#0A1F5C" },
    { media: "(prefers-color-scheme: dark)", color: "#0E0F1A" },
  ],
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Phone splash: the wordmark shows for a moment when the app or a tab is
// freshly opened. sessionStorage lasts as long as the tab, so it doesn't
// show again on reloads or moving between pages; only after the tab (or
// the home-screen app) is closed and opened again.
const SPLASH_CHECK = `try{if(sessionStorage.getItem("swag-splash"))document.documentElement.classList.add("splash-seen");else sessionStorage.setItem("swag-splash","1")}catch(e){}`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anton.variable} ${inter.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SPLASH_CHECK }} />
      </head>
      <body className="min-h-dvh bg-bg text-text">
        <div aria-hidden="true" className="swag-splash">
          <WordmarkHorizontal width={200} />
          <span className="swag-splash-line" />
        </div>
        {children}
      </body>
    </html>
  );
}
