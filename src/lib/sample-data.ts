import type { Product } from "@/components/ui/ProductCard";

// Sample content for the placeholder screens. Real data will come from
// Supabase (requests, orders) and Sanity (Drop Feed, Heat Charts).

// The worlds we shop in. Each keeps the same cobalt look, with its own
// one-line mood, so they sit side by side without clashing.
export type World =
  | "sneakers"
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
export function worldsFor(picks: World[]) {
  return [
    ...picks.map((id) => WORLDS.find((w) => w.id === id)!).filter(Boolean),
    ...WORLDS.filter((w) => !picks.includes(w.id)),
  ];
}

// Popular searches, listed in the phone search pop-up.
export const SEARCH_SUGGESTIONS = [
  "Jordan 4 Black Cat",
  "Signed match jersey",
  "Vintage mini tote",
  "First print manga",
  "Platform boots",
  "Silver signet ring",
];

export const FEATURED: Product[] = [
  { id: "1", brand: "Air Jordan", name: 'Jordan 4 Retro "Black Cat"', status: "rare", art: "shoe" },
  { id: "2", brand: "Supreme", name: "Box logo hoodie, FW25", status: "resale", art: "hoodie" },
  { id: "3", brand: "Vintage luxury", name: "Leather tote, mini", status: "sourceable", art: "bag" },
  { id: "4", brand: "Football", name: "Home jersey, player issue", status: "sourceable", art: "jersey" },
];

export type SearchItem = Product & { world: World };

export const SEARCH_ITEMS: SearchItem[] = [
  { id: "1", world: "sneakers", brand: "Air Jordan", name: 'Jordan 4 Retro "Black Cat"', status: "rare", art: "shoe" },
  { id: "5", world: "sneakers", brand: "Nike", name: "Dunk Low, panda", status: "sourceable", art: "shoe" },
  { id: "2", world: "streetwear", brand: "Supreme", name: "Box logo hoodie, FW25", status: "resale", art: "hoodie" },
  { id: "7", world: "streetwear", brand: "Stüssy", name: "Stock logo hoodie", status: "sourceable", art: "hoodie" },
  { id: "3", world: "luxury", brand: "Luxury house", name: "Leather tote, mini", status: "sourceable", art: "bag" },
  { id: "8", world: "vintage", brand: "Vintage", name: "Top handle bag, 1990s", status: "rare", art: "bag" },
  { id: "12", world: "archive", brand: "Archive designer", name: "Runway hoodie, 2003", status: "rare", art: "hoodie" },
  { id: "4", world: "sports", brand: "Football", name: "Home jersey, player issue", status: "sourceable", art: "jersey" },
  { id: "9", world: "sports", brand: "Basketball", name: "Signed road jersey", status: "resale", art: "jersey" },
  { id: "10", world: "art", brand: "Screen print", name: "Signed print, 1 of 100", status: "rare", art: "print" },
  { id: "13", world: "collectibles", brand: "Trading cards", name: "Sealed booster box", status: "resale", art: "figure" },
  { id: "14", world: "anime", brand: "Anime figure", name: "Scale figure, boxed", status: "sourceable", art: "figure" },
  { id: "15", world: "cosplay", brand: "Costume", name: "Hooded cloak, full fit", status: "sourceable", art: "hoodie" },
  { id: "16", world: "goth", brand: "Alt label", name: "Platform boots, buckled", status: "sourceable", art: "shoe" },
  { id: "17", world: "y2k", brand: "Y2K", name: "Logo baby tee", status: "sourceable", art: "jersey" },
  { id: "18", world: "watches", brand: "Swiss watch", name: "Steel diver, box and papers", status: "rare", art: "watch" },
  { id: "19", world: "jewellery", brand: "Silver studio", name: "Signet ring, sterling", status: "sourceable", art: "ring" },
  { id: "20", world: "techwear", brand: "Techwear", name: "Shell jacket, taped seams", status: "resale", art: "hoodie" },
];

// The weekly Heat Chart, ranked like a music chart: this week's position,
// last week's (null = new entry), best position so far and weeks on chart.
export const HEAT_WEEK = "Week of 30 Nov";
export const HEAT_CHART: { id: string; lastWeek: number | null; peak: number; weeks: number }[] = [
  { id: "1", lastWeek: 4, peak: 1, weeks: 6 },
  { id: "2", lastWeek: null, peak: 2, weeks: 1 },
  { id: "3", lastWeek: 2, peak: 1, weeks: 9 },
  { id: "14", lastWeek: 3, peak: 3, weeks: 4 },
  { id: "18", lastWeek: 7, peak: 5, weeks: 3 },
  { id: "9", lastWeek: 6, peak: 6, weeks: 2 },
  { id: "5", lastWeek: 5, peak: 1, weeks: 22 },
  { id: "16", lastWeek: null, peak: 8, weeks: 1 },
  { id: "12", lastWeek: 8, peak: 4, weeks: 11 },
  { id: "13", lastWeek: 10, peak: 9, weeks: 5 },
];

// How a piece moved: "up", "down", "same" or "new", with a short label.
export function heatMove(rank: number, lastWeek: number | null) {
  if (lastWeek === null) return { dir: "new" as const, label: "New" };
  if (lastWeek === rank) return { dir: "same" as const, label: "No change" };
  const n = Math.abs(lastWeek - rank);
  return lastWeek > rank
    ? { dir: "up" as const, label: `Up ${n} ${n === 1 ? "place" : "places"}` }
    : { dir: "down" as const, label: `Down ${n} ${n === 1 ? "place" : "places"}` };
}

// Profile sample data
export const PROFILE = {
  name: "Your name",
  handle: "@you",
  city: "Your city",
  memberSince: "Dec 2026",
  sizes: [
    { label: "Shoes", value: "UK 9 / US 10" },
    { label: "Tops", value: "L" },
    { label: "Bottoms", value: "32" },
    { label: "Ring", value: "S" },
  ],
  worlds: ["sneakers", "streetwear", "anime", "watches"] as World[],
  savedSearches: ["Jordan 4 Black Cat", "first print manga", "steel diver"],
};

export const WISHLIST = SEARCH_ITEMS.filter((i) => ["1", "14", "18", "16"].includes(i.id));

export const MY_REQUESTS: { id: string; name: string; state: string; shopper: string; date: string; chat?: string }[] = [
  { id: "r1", name: 'Jordan 4 "Black Cat", UK 9', state: "Quote ready", shopper: "ade", date: "2 Dec" },
  { id: "r2", name: "Scale figure, boxed", state: "Shopper searching", shopper: "mika", date: "1 Dec" },
  { id: "r4", name: "Box logo hoodie, FW25, size M", state: "Sourcing", shopper: "ade", date: "1 Dec", chat: "c1" },
  { id: "r5", name: "Steel diver, box and papers", state: "Shipped", shopper: "jay", date: "25 Nov", chat: "c2" },
  { id: "r3", name: "Signet ring, sterling", state: "Delivered", shopper: "sofia", date: "24 Nov" },
];

// Home category pills: "For you", then this person's worlds, then the rest.
export const CATEGORIES = ["For you", ...worldsFor(PROFILE.worlds).map((w) => w.label)];

// Vetted shoppers (sample). Real profiles come from Supabase later.
export type Shopper = {
  handle: string;
  name: string;
  city: string;
  worlds: World[];
  rating: number;
  finds: number;
  replies: string;
  since: string;
  bio: string;
  recent: string[]; // SEARCH_ITEMS ids
  photo?: string; // profile picture URL; initials show until there is one
  vetted?: boolean; // false = New (sample ones are vetted)
};

export const SHOPPERS: Shopper[] = [
  {
    handle: "ade",
    name: "Ade O.",
    city: "London",
    worlds: ["sneakers", "streetwear", "y2k"],
    rating: 4.9,
    finds: 212,
    replies: "under 1 hour",
    since: "2024",
    bio: "Raffles, back doors and boutique contacts across Europe. Grails are the fun part.",
    recent: ["1", "5", "2", "17"],
  },
  {
    handle: "mika",
    name: "Mika T.",
    city: "Tokyo",
    worlds: ["anime", "collectibles", "cosplay", "archive"],
    rating: 5.0,
    finds: 148,
    replies: "under 3 hours",
    since: "2025",
    bio: "Akihabara and Nakano most weekends. First prints, figures and sealed boxes.",
    recent: ["14", "13", "15", "12"],
  },
  {
    handle: "sofia",
    name: "Sofia R.",
    city: "Milan",
    worlds: ["luxury", "vintage", "jewellery"],
    rating: 4.8,
    finds: 96,
    replies: "same day",
    since: "2024",
    bio: "Boutique and consignment sourcing. Every piece authenticated before it ships.",
    recent: ["3", "8", "19"],
  },
  {
    handle: "jay",
    name: "Jay M.",
    city: "New York",
    worlds: ["sports", "watches", "techwear", "goth"],
    rating: 4.9,
    finds: 173,
    replies: "under 2 hours",
    since: "2023",
    bio: "Match worn, signed and player issue. Watches with full papers only.",
    recent: ["9", "4", "18", "16"],
  },
];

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

// Rough rates per 1 US dollar (Dec 2026) so budgets read naturally in
// each currency. Swap for live rates when payments are built.
export const CURRENCIES: { code: string; perUsd: number }[] = [
  { code: "USD", perUsd: 1 },
  { code: "GBP", perUsd: 0.75 },
  { code: "EUR", perUsd: 0.87 },
  { code: "CAD", perUsd: 1.4 },
  { code: "AUD", perUsd: 1.53 },
  { code: "JPY", perUsd: 158 },
  { code: "NGN", perUsd: 1370 },
];

function niceAmount(usd: number, perUsd: number) {
  const x = usd * perUsd;
  const step = 10 ** Math.max(0, Math.floor(Math.log10(x)) - 1);
  return Math.round(x / step) * step;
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
      currencyDisplay: "narrowSymbol",
      notation: n >= 100000 ? "compact" : "standard",
      maximumFractionDigits: n >= 100000 ? 1 : 0,
    }).format(n);
  };
  if (b.min === undefined) return `Under ${fmt(b.max!)}`;
  if (b.max === undefined) return `${fmt(b.min)}+`;
  return `${fmt(b.min)} to ${fmt(b.max)}`;
}

// a piece in the app by id (for requests started from it)
export function findProduct(id: string | null | undefined): SearchItem | undefined {
  return id ? SEARCH_ITEMS.find((i) => i.id === id) : undefined;
}
