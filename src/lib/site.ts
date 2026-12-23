// The public address, for search engines and link previews.
export const SITE_URL = (process.env.NEXT_PUBLIC_SITE_URL ?? "https://coulditbethis.com").replace(/\/$/, "");
export const SITE_NAME = "CouldItBeThis";
export const SHOPPER_APP_NAME = "CIBT Shopper"; // under the shopper app's home screen icon (iPhone cuts longer ones)
export const SITE_DESCRIPTION =
  "Personal shoppers find, check and deliver luxury, streetwear, rare collabs and sports pieces, worldwide.";

// Private pages: never in search results
export const NO_INDEX = { robots: { index: false, follow: false } } as const;
