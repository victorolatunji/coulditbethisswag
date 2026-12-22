import type { ItemStatus } from "@/components/ui/StatusPill";
import { worldLabel } from "@/lib/catalog";

// Pieces people can request. Admins add them at /admin/items; the
// database only shows drafts and hidden ones to admins.

export type ItemState = "draft" | "published" | "hidden";

export type Item = {
  id: string;
  name: string;
  brand: string;
  world: string;
  status: ItemStatus;
  description: string;
  sizes: string[];
  photos: string[]; // public links, cover first
  photosOk: boolean; // our own photos, or we have permission
  onHome: boolean;
  onHeat: boolean; // picked by hand for the Heat page
  state: ItemState;
};

export const PHOTOS_MAX = 6;
export const SIZES_MAX = 40;

type Row = Record<string, any>; // eslint-disable-line @typescript-eslint/no-explicit-any

export function toItem(r: Row): Item {
  return {
    id: r.id,
    name: r.name,
    brand: r.brand,
    world: r.world,
    status: r.status,
    description: r.description ?? "",
    sizes: r.sizes ?? [],
    photos: r.photos ?? [],
    photosOk: !!r.photos_ok,
    onHome: !!r.on_home,
    onHeat: !!r.on_heat,
    state: r.state,
  };
}

// "UK 6, UK 7, UK 7" -> ["UK 6", "UK 7"]
export function parseSizes(text: string) {
  return [...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))];
}

// every word has to be in the brand, name or world
export function itemMatches(item: Item, query: string) {
  const text = `${item.brand} ${item.name} ${worldLabel(item.world)}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
