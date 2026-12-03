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

export const HEAT_CHART = [
  { rank: 1, name: 'Jordan 4 "Black Cat"', note: "Up 3 places" },
  { rank: 2, name: "Box logo hoodie, FW25", note: "New this week" },
  { rank: 3, name: "Leather tote, mini", note: "Down 1 place" },
];
