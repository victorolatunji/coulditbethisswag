// The lists the whole app shares: worlds, conditions, budgets, currencies.

// The worlds we shop in. Each keeps the same cobalt look, with its own
// one-line mood, so they sit side by side without clashing.
export type World =
  | "sneakers"
  | "footwear"
  | "streetwear"
  | "luxury"
  | "vintage"
  | "archive"
  | "sports"
  | "art"
  | "collectibles"
  | "anime"
  | "cosplay"
  | "goth"
  | "y2k"
  | "watches"
  | "jewellery"
  | "techwear";

// Listed in popularity order (a starting guess). Later this order comes
// from real searches and requests.
export const WORLDS: { id: World; label: string; mood: string }[] = [
  { id: "sneakers", label: "Sneakers", mood: "Grails, retros and the pair you missed." },
  { id: "footwear", label: "Footwear", mood: "Boots, loafers, heels and every pair." },
  { id: "streetwear", label: "Streetwear", mood: "Drops, collabs and boxed logos." },
  { id: "luxury", label: "Luxury", mood: "Houses, runway and quiet pieces." },
  { id: "sports", label: "Sports", mood: "Player issue, match worn, signed." },
  { id: "collectibles", label: "Collectibles", mood: "Cards, toys and sealed boxes." },
  { id: "anime", label: "Anime & Manga", mood: "Figures, merch and first prints." },
  { id: "vintage", label: "Vintage", mood: "Pre-loved, one of one, worn in." },
  { id: "watches", label: "Watches", mood: "References, papers and box sets." },
  { id: "jewellery", label: "Jewellery", mood: "Silver, chains and signet rings." },
  { id: "y2k", label: "Y2K", mood: "Low rise, logos and early 2000s." },
  { id: "archive", label: "Archive", mood: "Designer seasons people still chase." },
  { id: "art", label: "Art", mood: "Prints, editions and gallery pieces." },
  { id: "goth", label: "Goth & Alt", mood: "Dark labels, platforms and hardware." },
  { id: "techwear", label: "Techwear", mood: "Shells, straps and utility." },
  { id: "cosplay", label: "Cosplay & Costume", mood: "Full fits, props and wigs." },
];

// The person's own picks first (set at sign-up, editable in "My worlds"),
// then everything else in popularity order.
export function worldsFor(picks: string[]) {
  return [
    ...WORLDS.filter((w) => picks.includes(w.id)),
    ...WORLDS.filter((w) => !picks.includes(w.id)),
  ];
}

export const worldLabel = (id: string) => WORLDS.find((w) => w.id === id)?.label ?? id;

// An item's worlds: its main one first, each once. Sneakers are footwear too.
export function itemWorlds(main: string, also: string[]) {
  const all = [main, ...also].filter(Boolean);
  return [...new Set(all.includes("sneakers") ? [...all, "footwear"] : all)];
}

// Condition the client will accept, clearest first.
export const CONDITIONS = ["Brand new", "Like new", "Used", "Any"];

// What the client is comfortable spending, in US dollars. Shown converted
// into the client's currency. Item prices are never shown; the shopper
// replies with a quote.
export const BUDGETS: { id: string; min?: number; max?: number }[] = [
  { id: "flexible" },
  { id: "under-250", max: 250 },
  { id: "250-750", min: 250, max: 750 },
  { id: "750-2000", min: 750, max: 2000 },
  { id: "2000-5000", min: 2000, max: 5000 },
  { id: "5000-plus", min: 5000 },
];

// until someone picks their own in Profile (the database starts accounts with it too)
export const DEFAULT_CURRENCY = "CAD";

// Rough rates per 1 US dollar (Dec 2026) so budgets read naturally in
// each currency. Swap for live rates when payments are built.
export const CURRENCIES: { code: string; perUsd: number }[] = [
  { code: "CAD", perUsd: 1.4 },
  { code: "USD", perUsd: 1 },
  { code: "GBP", perUsd: 0.75 },
  { code: "EUR", perUsd: 0.87 },
  { code: "AUD", perUsd: 1.53 },
  { code: "JPY", perUsd: 158 },
  { code: "NGN", perUsd: 1370 },
];

function niceAmount(usd: number, perUsd: number) {
  const x = usd * perUsd;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1);
  return Math.round(x / step) * step;
}

// the most a budget allows, as budgetLabel shows it (null: no upper limit)
export function budgetMax(b: (typeof BUDGETS)[number], code: string) {
  const perUsd = CURRENCIES.find((c) => c.code === code)?.perUsd;
  return b.max === undefined || !perUsd ? null : niceAmount(b.max, perUsd);
}

// e.g. "Under £190", "$250 to $750", "₦6.9M+"
export function budgetLabel(b: (typeof BUDGETS)[number], code: string) {
  if (b.min === undefined && b.max === undefined) return "Flexible";
  const perUsd = CURRENCIES.find((c) => c.code === code)?.perUsd ?? 1;
  const fmt = (usd: number) => {
    const n = niceAmount(usd, perUsd);
    return new Intl.NumberFormat("en", {
      style: "currency",
      currency: code,
      currencyDisplay: code === "CAD" || code === "AUD" ? "symbol" : "narrowSymbol", // CA$ and A$, so nobody reads US dollars
      notation: n >= 100000 ? "compact" : "standard",
      maximumFractionDigits: n >= 100000 ? 1 : 0,
    }).format(n);
  };
  if (b.min === undefined) return `Under ${fmt(b.max!)}`;
  if (b.max === undefined) return `${fmt(b.min)}+`;
  return `${fmt(b.min)} to ${fmt(b.max)}`;
}
