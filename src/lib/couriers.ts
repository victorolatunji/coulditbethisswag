// Couriers a shopper can pick when a piece ships, and each one's own
// tracking page. No page: the number is shown on its own.
const PAGES: Record<string, ((n: string) => string) | null> = {
  DHL: (n) => `https://www.dhl.com/global-en/home/tracking/tracking-express.html?submit=1&tracking-id=${n}`,
  FedEx: (n) => `https://www.fedex.com/fedextrack/?trknbr=${n}`,
  UPS: (n) => `https://www.ups.com/track?tracknum=${n}`,
  USPS: (n) => `https://tools.usps.com/go/TrackConfirmAction?tLabels=${n}`,
  "Canada Post": (n) => `https://www.canadapost-postescanada.ca/track-reperage/en#/search?searchFor=${n}`,
  Purolator: (n) => `https://www.purolator.com/en/shipping/tracker?pin=${n}`,
  "Royal Mail": (n) => `https://www.royalmail.com/track-your-item#/tracking-results/${n}`,
  Evri: (n) => `https://www.evri.com/track/parcel/${n}`,
  DPD: null,
  Aramex: null,
};

export const COURIERS = Object.keys(PAGES);

export function trackingUrl(courier: string | null, tracking: string | null) {
  if (!courier || !tracking || !Object.hasOwn(PAGES, courier)) return null;
  return PAGES[courier]?.(encodeURIComponent(tracking)) ?? null;
}
