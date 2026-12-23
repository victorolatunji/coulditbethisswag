// What a piece is, so the request form asks for the right size.
export const KINDS = [
  { id: "shoes", label: "Shoes", size: "e.g. US 10", needsSize: true },
  { id: "clothing", label: "Clothing", size: "e.g. M or W32", needsSize: true },
  { id: "bag", label: "Bag", size: "e.g. small, 30 cm", needsSize: false },
  { id: "watch", label: "Watch", size: "e.g. 40 mm", needsSize: false },
  { id: "jewellery", label: "Jewellery", size: "e.g. ring US 7, 18 cm", needsSize: false },
  { id: "other", label: "Other", size: "", needsSize: false }, // art, collectibles and so on: no size box
] as const;

export type Kind = (typeof KINDS)[number]["id"];
export const kindOf = (id: string | null | undefined) => KINDS.find((k) => k.id === id) ?? null;

// Worlds that settle it on their own.
const WORLD_KIND: Record<string, Kind> = {
  sneakers: "shoes",
  footwear: "shoes",
  watches: "watch",
  jewellery: "jewellery",
  collectibles: "other",
  anime: "other",
  art: "other",
};

// The words in a name that give it away, checked in this order.
const WORDS: [Kind, RegExp][] = [
  ["watch", /\b(watch|rolex|submariner|datejust|daytona|royal oak|nautilus|speedmaster|seamaster|santos|g-shock|casio|chronograph|cartier tank)\b/i],
  ["jewellery", /\b(ring|rings|chain|necklace|bracelet|earrings?|pendant|bangle|cuban|choker|anklet|brooch|grillz?)\b/i],
  ["bag", /\b(bag|tote|backpack|clutch|purse|wallet|luggage|suitcase|cabin case|duffle|duffel|pouch|birkin|kelly|speedy|neverfull|bucket(?! hat)|alma|keepall|pochette|crossbody|satchel|shopper|cardholder|card holder)\b/i],
  ["shoes", /\b(sneakers?|shoes?|trainers?|jordan \d+|air jordan|dunk|yeezy boost|yeezy \d+|boots?|loafers?|heels?|slides?|sandals?|air max|air force|samba|gazelle|clogs?|mules?|runners?|new balance \d+|nb \d+|cortez|foamposite|roadsta|bapesta|slippers?|derby|oxfords?|pumps?)\b/i],
  ["clothing", /\b(hoodie|tee|t-shirt|shirt|jacket|coat|jersey|kit|pants|trousers|jeans|shorts|sweater|sweatshirt|crewneck|cardigan|dress|skirt|vest|puffer|parka|top|tracksuit|fleece|knit|polo|beanie|cap|hat|socks|blazer|suit|overshirt|windbreaker|anorak|joggers|sweatpants|gilet|bomber|leggings|bodysuit|corset)\b/i],
];

// Our best guess for an item: its name first, then its world, else Other.
// Admin can always set it by hand on the item.
export function guessKind(name: string, world?: string | null, worlds: string[] = []): Kind {
  for (const [kind, re] of WORDS) if (re.test(name)) return kind;
  for (const w of [world, ...worlds]) if (w && WORLD_KIND[w]) return WORLD_KIND[w];
  return "other";
}

// From a world picked on the request form: only when the world makes it certain.
export const kindFromWorld = (world: string | null) => (world ? (WORLD_KIND[world] ?? null) : null);

// Men's or Women's: sizes differ, so shoes and clothing must say.
export const FITS = [
  { id: "mens", label: "Men's" },
  { id: "womens", label: "Women's" },
  { id: "unisex", label: "Unisex" },
  { id: "kids", label: "Kids" },
] as const;
export type Fit = (typeof FITS)[number]["id"];
export const fitOf = (id: string | null | undefined) => FITS.find((f) => f.id === id) ?? null;
export const needsFit = (kind: string | null | undefined) => kind === "shoes" || kind === "clothing";

// from an item's name, only when it says so
export function guessFit(name: string): Fit | null {
  if (/\b(women'?s?|wmns|womens|ladies)\b/i.test(name)) return "womens";
  if (/\b(kids?|gs|ps|td|toddler|youth|junior)\b/i.test(name)) return "kids";
  if (/\b(men'?s|mens)\b/i.test(name)) return "mens";
  if (/\bunisex\b/i.test(name)) return "unisex";
  return null;
}

// "Men's shoes", "Women's clothing", "Bag"...: for shoppers reading a request
export function kindLine(kind: string | null | undefined, fit: string | null | undefined) {
  const k = kindOf(kind);
  if (!k) return null;
  const f = needsFit(kind) ? fitOf(fit) : null;
  return f ? `${f.label} ${k.label.toLowerCase()}` : k.label;
}

// "Needed by 3 Jan", or nothing for no rush
export function needByLine(date: string | null | undefined) {
  if (!date) return null;
  const d = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return null;
  return `Needed by ${d.toLocaleDateString("en-GB", { day: "numeric", month: "short", timeZone: "UTC" })}`;
}
