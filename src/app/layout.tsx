import type { Metadata, Viewport } from "next";
import { Anton, Inter } from "next/font/google";
import { Motto } from "@/components/brand/Motto";
import { WordmarkHorizontal } from "@/components/brand/Wordmark";
import { MOTTOS } from "@/lib/motto";
import { LIVE_SOCIALS, SITE_DESCRIPTION, SITE_NAME, SITE_TAGLINE, SITE_URL } from "@/lib/site";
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
  metadataBase: new URL(SITE_URL),
  title: {
    default: `${SITE_NAME} · ${SITE_TAGLINE}`,
    template: "%s · CouldItBeThis",
  },
  description: SITE_DESCRIPTION,
  applicationName: SITE_NAME,
  keywords: ["personal shopper", "sourcing", "sneakers", "streetwear", "luxury", "rare collabs", "worldwide delivery"],
  openGraph: { type: "website", siteName: SITE_NAME, locale: "en", description: SITE_DESCRIPTION },
  twitter: { card: "summary_large_image" },
  // the "?" logo (lib/logo.ts). ?blue is there so browsers fetch the new one
  icons: {
    icon: { url: "/icon.svg?blue", sizes: "any", type: "image/svg+xml" },
    apple: { url: "/icons/silver-blue-180", sizes: "180x180", type: "image/png" },
  },
  appleWebApp: {
    capable: true,
    title: "CouldItBeThis", // the name under the home screen icon (iPhone cuts longer ones)
    // "default": the app starts below the status bar, so iOS 26 has nothing
    // of ours to blur up there (takes effect when the app is added again)
    statusBarStyle: "default",
  },
};

const STRUCTURED_DATA = {
  "@context": "https://schema.org",
  "@graph": [
    {
      "@type": "Organization",
      name: SITE_NAME,
      url: SITE_URL,
      logo: `${SITE_URL}/icon.svg`,
      slogan: MOTTOS.client[0],
      description: `${SITE_TAGLINE}. ${SITE_DESCRIPTION}`,
      areaServed: "Worldwide",
      email: "hello@coulditbethis.com",
      ...(LIVE_SOCIALS.length > 0 && { sameAs: LIVE_SOCIALS.map((s) => s.href) }),
    },
    { "@type": "WebSite", name: SITE_NAME, url: SITE_URL, description: SITE_DESCRIPTION },
  ],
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
// The shopper side (not /shoppers, the public list) gets its own line.
const SPLASH_CHECK = `if(/^\\/shopper(\\/|$)/.test(location.pathname))document.documentElement.classList.add("splash-shopper");try{if(sessionStorage.getItem("swag-splash"))document.documentElement.classList.add("splash-seen");else sessionStorage.setItem("swag-splash","1")}catch(e){}`;

// iPhones zoom the page in when you tap a field with small text. This stops
// that, and pinching to zoom still works. iPhone and iPad only: on Android
// the same setting would block pinching, and it doesn't zoom in anyway.
// (It waits for the page to start up: changing the tag earlier makes React
// add a second one, which would cancel it.)
const NO_FIELD_ZOOM = `(function(){var n=navigator;if(!/iP(hone|ad|od)/.test(n.userAgent)&&!(n.platform==="MacIntel"&&n.maxTouchPoints>1))return;function set(){document.querySelectorAll('meta[name="viewport"]').forEach(function(m){if(m.content.indexOf("maximum-scale")<0)m.content+=", maximum-scale=1"})}addEventListener("load",function(){setTimeout(set,1000)});document.addEventListener("touchstart",set,{capture:true,passive:true})})()`;

// Android offers its own "Install?" box early on. Keep it for when someone
// taps Add it (lib/home-screen.ts), instead of the browser showing its own bar.
const KEEP_INSTALL = `addEventListener("beforeinstallprompt",function(e){e.preventDefault();window.swagInstall=e})`;

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html lang="en" className={`${anton.variable} ${inter.variable} antialiased`} suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: SPLASH_CHECK }} />
        <script dangerouslySetInnerHTML={{ __html: NO_FIELD_ZOOM }} />
        <script dangerouslySetInnerHTML={{ __html: KEEP_INSTALL }} />
      </head>
      <body className="min-h-dvh bg-bg text-text">
        {/* who we are, for search engines */}
        <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(STRUCTURED_DATA) }} />
        <div aria-hidden="true" className="swag-splash">
          <WordmarkHorizontal width={116} />
          <span className="swag-splash-line" />
          <span className="swag-splash-motto">
            <span className="swag-splash-client">
              <Motto>{MOTTOS.client[0]}</Motto>
            </span>
            <span className="swag-splash-shopper">
              <Motto>{MOTTOS.shopper[0]}</Motto>
            </span>
          </span>
        </div>
        {children}
      </body>
    </html>
  );
}
