import { guessKind, kindOf, type Kind } from "@/lib/kinds";
import type { ItemStatus } from "@/components/ui/StatusPill";
import { worldLabel } from "@/lib/catalog";

// Pieces people can request. Admins add them at /admin/items; the
// database only shows drafts and hidden ones to admins.

export type ItemState = "draft" | "published" | "hidden";

export type Item = {
  id: string;
  name: string;
  brand: string;
  world: string; // the main one
  worlds: string[]; // every world it shows in, main one first
  status: ItemStatus;
  description: string;
  // facts for the item page, each optional
  released: number | null; // the year it first came out
  model: string;
  designer: string;
  colour: string;
  sizes: string[];
  kind: Kind; // shoes, clothing, bag...: set in admin, else guessed from the name and world
  kindSet: boolean; // set by hand in admin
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
    worlds: r.worlds?.length ? r.worlds : [r.world],
    status: r.status,
    description: r.description ?? "",
    released: r.released ?? null,
    model: r.model ?? "",
    designer: r.designer ?? "",
    colour: r.colour ?? "",
    sizes: r.sizes ?? [],
    kind: kindOf(r.kind)?.id ?? guessKind(r.name ?? "", r.world, r.worlds ?? []),
    kindSet: !!kindOf(r.kind),
    photos: r.photos ?? [],
    photosOk: !!r.photos_ok,
    onHome: !!r.on_home,
    onHeat: !!r.on_heat,
    state: r.state,
  };
}

// the name with its brand, said once ("Nike SB Dunk", not "Nike Nike SB Dunk")
export function fullName(item: { brand: string; name: string }) {
  return item.name.toLowerCase().includes(item.brand.toLowerCase()) ? item.name : `${item.brand} ${item.name}`;
}

// A photo credit typed at the end of a description ("... Photo: Name,
// licence") is shown apart, in small print. The licences ask us to say when
// a picture was changed, so "background removed" is shown as just "edited".
export function splitCredit(description: string) {
  const at = description.search(/\bPhotos?( by)?: /i);
  if (at < 0) return { text: description, credit: "" };
  const credit = description.slice(at).trim().replace(/\b(the )?background (was |has been )?removed\b/gi, "edited");
  return { text: description.slice(0, at).trim(), credit };
}

// "UK 6, UK 7, UK 7" -> ["UK 6", "UK 7"]
export function parseSizes(text: string) {
  return [...new Set(text.split(",").map((s) => s.trim()).filter(Boolean))];
}

// every word has to be in the brand, name, worlds or facts
export function itemMatches(item: Item, query: string) {
  const text = `${item.brand} ${item.name} ${item.worlds.map(worldLabel).join(" ")} ${item.model} ${item.designer} ${item.colour}`.toLowerCase();
  return query
    .toLowerCase()
    .split(/\s+/)
    .every((word) => text.includes(word));
}
