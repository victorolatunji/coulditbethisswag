import type { Product } from "@/components/ui/ProductCard";

// Sample content for the placeholder screens. Real data will come from
// Supabase (requests, orders) and Sanity (Drop Feed, Heat Charts).
export const CATEGORIES = ["For you", "Sneakers", "Streetwear", "Luxury", "Sports"];

export const FEATURED: Product[] = [
  { id: "1", brand: "Air Jordan", name: 'Jordan 4 Retro "Black Cat"', status: "rare", art: "shoe" },
  { id: "2", brand: "Supreme", name: "Box logo hoodie, FW25", status: "resale", art: "hoodie" },
  { id: "3", brand: "Vintage luxury", name: "Leather tote, mini", status: "sourceable", art: "bag" },
  { id: "4", brand: "Football", name: "Home jersey, player issue", status: "sourceable", art: "jersey" },
];

// The worlds we shop in. Each keeps the same cobalt look, with its own
// one-line mood, so they sit side by side without clashing.
export type World = "sneakers" | "streetwear" | "luxury" | "sports" | "art";

export const WORLDS: { id: World; label: string; mood: string }[] = [
  { id: "sneakers", label: "Sneakers", mood: "Grails, retros and the pair you missed." },
  { id: "streetwear", label: "Streetwear", mood: "Drops, collabs and boxed logos." },
  { id: "luxury", label: "Luxury", mood: "Houses, vintage and quiet pieces." },
  { id: "sports", label: "Sports", mood: "Player issue, match worn, signed." },
  { id: "art", label: "Art", mood: "Prints, toys and limited editions." },
];

export type SearchItem = Product & { world: World };

export const SEARCH_ITEMS: SearchItem[] = [
  { id: "1", world: "sneakers", brand: "Air Jordan", name: 'Jordan 4 Retro "Black Cat"', status: "rare", art: "shoe" },
  { id: "5", world: "sneakers", brand: "Nike", name: "Dunk Low, panda", status: "sourceable", art: "shoe" },
  { id: "6", world: "sneakers", brand: "New Balance", name: "990v6, grey", status: "sourceable", art: "shoe" },
  { id: "2", world: "streetwear", brand: "Supreme", name: "Box logo hoodie, FW25", status: "resale", art: "hoodie" },
  { id: "7", world: "streetwear", brand: "Stüssy", name: "Stock logo hoodie", status: "sourceable", art: "hoodie" },
  { id: "3", world: "luxury", brand: "Vintage luxury", name: "Leather tote, mini", status: "sourceable", art: "bag" },
  { id: "8", world: "luxury", brand: "Vintage luxury", name: "Top handle bag, 1990s", status: "rare", art: "bag" },
  { id: "4", world: "sports", brand: "Football", name: "Home jersey, player issue", status: "sourceable", art: "jersey" },
  { id: "9", world: "sports", brand: "Basketball", name: "Signed road jersey", status: "resale", art: "jersey" },
  { id: "10", world: "art", brand: "Screen print", name: "Signed print, 1 of 100", status: "rare", art: "print" },
  { id: "11", world: "art", brand: "Gallery edition", name: "Open edition poster", status: "sourceable", art: "print" },
];

export const HEAT_CHART = [
  { rank: 1, name: 'Jordan 4 "Black Cat"', note: "Up 3 places" },
  { rank: 2, name: "Box logo hoodie, FW25", note: "New this week" },
  { rank: 3, name: "Leather tote, mini", note: "Down 1 place" },
];
