// The public address, for search engines and link previews.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://coulditbethis.com").replace(/\/$/, "");
export const SITE_NAME = "CouldItBeThis";
export const SITE_DESCRIPTION =
  "You name the SWAG, we find it. Vetted personal shoppers source, authenticate and deliver luxury, streetwear, rare collabs and sports pieces worldwide.";

// Private pages: never in search results
export const NO_INDEX = { robots: { index: false, follow: false } } as const;
