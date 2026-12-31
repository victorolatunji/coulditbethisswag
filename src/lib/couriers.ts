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

// ---- which courier a tracking number belongs to ----
// From each one's public number format and its own check digit, so a guess is
// rarely wrong. Null when it could be two of them, or none we know.
const digits = (n: string) => [...n].map(Number);
// the last digit makes the weighted sum of the others end in 0
function mod10(n: string, first: number, second: number) {
  const d = digits(n);
  const check = d.pop();
  return (10 - (d.reduce((sum, x, i) => sum + x * (i % 2 ? second : first), 0) % 10)) % 10 === check;
}
function weighted(n: string, weights: number[], modulo: number) {
  return digits(n).slice(0, weights.length).reduce((sum, x, i) => sum + x * weights[i], 0) % modulo;
}
const luhn = (n: string) => digits(n).reverse().reduce((sum, x, i) => sum + (i % 2 ? (x * 2 > 9 ? x * 2 - 9 : x * 2) : x), 0) % 10 === 0;
// the post's own international number: AA123456785CA
function postal(n: string, country: string) {
  if (!new RegExp(`^[A-Z]{2}\\d{9}${country}$`).test(n)) return false;
  const left = 11 - weighted(n.slice(2, 10), [8, 6, 4, 2, 3, 5, 9, 7], 11);
  return (left === 10 ? 0 : left === 11 ? 5 : left) === Number(n[10]);
}

const LOOKS_LIKE: Record<string, (n: string) => boolean> = {
  UPS: (n) => /^1Z[A-Z0-9]{15}\d$/.test(n),
  FedEx: (n) => (/^\d{12}$/.test(n) && (weighted(n, [3, 1, 7, 3, 1, 7, 3, 1, 7, 3, 1], 11) % 10) === Number(n[11])) || (/^\d{15}$/.test(n) && mod10(n, 1, 3)),
  USPS: (n) => (/^9[1-5]\d{20}$/.test(n) && mod10(n, 3, 1)) || postal(n, "US"),
  "Canada Post": (n) => (/^\d{16}$/.test(n) && mod10(n, 3, 1)) || postal(n, "CA"),
  Purolator: (n) => /^[A-Z]{3}\d{9}$/.test(n) || (/^[0-5]\d{11}$/.test(n) && luhn(n)),
  "Royal Mail": (n) => postal(n, "GB"),
  DHL: (n) => (/^\d{10}$/.test(n) && Number(n.slice(0, 9)) % 7 === Number(n[9])) || /^JVGL\d{9,}$/.test(n),
};

export function guessCourier(tracking: string): string | null {
  const n = tracking.replace(/[\s-]/g, "").toUpperCase();
  const found = Object.keys(LOOKS_LIKE).filter((c) => LOOKS_LIKE[c](n));
  return found.length === 1 ? found[0] : null;
}
