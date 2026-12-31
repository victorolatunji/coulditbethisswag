// The public address, for search engines and link previews.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://coulditbethis.com").replace(/\/$/, "");
export const SITE_NAME = "CouldItBeThis";
export const SHOPPER_APP_NAME = "CIBT Shopper"; // under the shopper app's home screen icon (iPhone cuts longer ones)
export const SITE_TAGLINE = "The personal shopping marketplace"; // what we are, in a few words. Never a city or country: we're worldwide
export const SITE_DESCRIPTION =
  "Name the piece you want and personal shoppers send you quotes, then find it, check it and deliver it. Luxury, streetwear, sneakers and rare collabs, worldwide.";

// Our social pages. Turn one on (live: true) once we've made the account: it then
// shows in the menu, in the app's emails and in what search engines read.
export const SOCIAL_LINKS = [
  { id: "instagram", label: "Instagram", href: "https://instagram.com/coulditbethis.com", live: false },
  { id: "tiktok", label: "TikTok", href: "https://tiktok.com/@coulditbethis.com", live: false },
  { id: "x", label: "X", href: "https://x.com/coulditbethis", live: false },
  { id: "pinterest", label: "Pinterest", href: "https://pinterest.com/coulditbethis_com", live: false },
] as const satisfies { id: string; label: string; href: string; live: boolean }[];
export const LIVE_SOCIALS = SOCIAL_LINKS.filter((s: { live: boolean }) => s.live);

// Our own test shoppers: only people who are signed in see them, never
// visitors or search engines. Empty this list to show them again.
export const TEST_SHOPPERS: readonly string[] = ["testshopper", "victorcoker"];

// Private pages: never in search results
export const NO_INDEX = { robots: { index: false, follow: false } } as const;
