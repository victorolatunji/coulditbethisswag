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

// Rotates through the empty search bar.
export const SEARCH_SUGGESTIONS = [
  'Try "Jordan 4 Black Cat"',
  'Try "signed match jersey"',
  'Try "vintage mini tote"',
  'Try "first print manga"',
  'Try "platform boots"',
  'Try "cosplay cloak"',
  'Try "silver signet ring"',
  'Try "sealed booster box"',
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

export const HEAT_CHART = [
  { rank: 1, name: 'Jordan 4 "Black Cat"', note: "Up 3 places" },
  { rank: 2, name: "Box logo hoodie, FW25", note: "New this week" },
  { rank: 3, name: "Leather tote, mini", note: "Down 1 place" },
];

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

export const MY_REQUESTS = [
  { id: "r1", name: 'Jordan 4 "Black Cat", UK 9', state: "Quote ready" },
  { id: "r2", name: "Scale figure, boxed", state: "Shopper searching" },
  { id: "r3", name: "Signet ring, sterling", state: "Delivered" },
];

// Home category pills: "For you", then this person's worlds, then the rest.
export const CATEGORIES = ["For you", ...worldsFor(PROFILE.worlds).map((w) => w.label)];
