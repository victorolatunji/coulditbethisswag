"use client";

import { kindOf } from "@/lib/kinds";
import { useRouter } from "next/navigation";
import { useState } from "react";
import type { ItemStatus } from "@/components/ui/StatusPill";
import { SIZES_MAX } from "@/lib/items";
import { newId } from "@/lib/new-id";
import { itemWorlds, worldLabel, WORLDS } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/client";

// Loads many items at once from one pack file, always as drafts. It saves
// with the admin's own sign-in, so the database applies the same rules as
// the Add item form. The file is { items: [...] }, photos inside it. Each
// item has a main `world`, and can list others in `worlds`.

type PackItem = {
  name: string;
  brand: string;
  world: string;
  worlds: string[]; // main one first
  status: ItemStatus;
  sizes: string[];
  description: string;
  released: number | null;
  model: string | null;
  designer: string | null;
  colour: string | null;
  kind: string | null; // only if the pack says; otherwise guessed from the name and world
  photo: string; // "data:image/webp;base64,..."
};
type Step = "ready" | "have" | "saving" | "saved" | "failed";

const STATUSES = ["sourceable", "rare", "resale"];
const PHOTO = /^data:image\/(webp|png|jpeg);base64,/;
const SAYS: Record<Step, string> = { ready: "", have: "Already added", saving: "Saving…", saved: "Saved", failed: "Didn't save" };

const keyOf = (i: { brand: string; name: string }) => `${i.brand} ${i.name}`.trim().toLowerCase();
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : null);

// one item from the file, or null if it breaks a rule of the Add item form
function read(raw: unknown): PackItem | null {
  if (!raw || typeof raw !== "object") return null;
  const r = raw as Record<string, unknown>;
  const name = text(r.name, 120);
  const brand = text(r.brand, 80);
  const sizes = Array.isArray(r.sizes) ? r.sizes.filter((s): s is string => typeof s === "string" && !!s.trim()) : [];
  const released = typeof r.released === "number" ? r.released : null;
  if (!name || name.length < 2 || !brand || sizes.length > SIZES_MAX) return null;
  const worlds = r.worlds ?? []; // older packs only have the main one
  if (!Array.isArray(worlds) || ![r.world, ...worlds].every((id) => WORLDS.some((w) => w.id === id)) || !STATUSES.includes(r.status as string)) return null;
  if (released && !/^(18|19|20)\d\d$/.test(String(released))) return null;
  if (typeof r.photo !== "string" || !PHOTO.test(r.photo)) return null;
  return {
    name,
    brand,
    world: r.world as string,
    worlds: itemWorlds(r.world as string, worlds),
    status: r.status as ItemStatus,
    sizes,
    description: text(r.description, 1000) ?? "",
    released,
    model: text(r.model, 80),
    designer: text(r.designer, 80),
    colour: text(r.colour, 80),
    kind: kindOf(typeof r.kind === "string" ? r.kind : null)?.id ?? null,
    photo: r.photo,
  };
}

export function ImportItems() {
  const router = useRouter();
  const [items, setItems] = useState<PackItem[]>([]);
  const [steps, setSteps] = useState<Record<string, Step>>({});
  const [photosOk, setPhotosOk] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const left = items.filter((i) => steps[keyOf(i)] === "ready" || steps[keyOf(i)] === "failed");
  const total = items.filter((i) => steps[keyOf(i)] !== "have").length;
  const at = items.filter((i) => steps[keyOf(i)] === "saved" || steps[keyOf(i)] === "saving").length;

  async function open(file: File) {
    setError("");
    setItems([]);
    setPhotosOk(false);
    setBusy(true);
    try {
      const raw = JSON.parse(await file.text())?.items;
      const list: (PackItem | null)[] = Array.isArray(raw) ? raw.map(read) : [];
      const bad = list.indexOf(null);
      if (!list.length) return setError("This isn't an item pack.");
      if (bad >= 0) return setError(`Item ${bad + 1} in this pack has something missing.`);
      const pack = list as PackItem[];
      if (new Set(pack.map(keyOf)).size < pack.length) return setError("This pack has the same item twice.");
      const { data, error } = await createClient().from("items").select("name, brand");
      if (error) return setError("Couldn't check your items. Try again.");
      const have = new Set((data ?? []).map(keyOf));
      setSteps(Object.fromEntries(pack.map((i) => [keyOf(i), have.has(keyOf(i)) ? "have" : "ready"])));
      setItems(pack);
    } catch {
      setError("Couldn't open this file.");
    } finally {
      setBusy(false);
    }
  }

  async function saveOne({ photo, ...item }: PackItem) {
    const supabase = createClient();
    const storage = supabase.storage.from("items");
    const blob = await (await fetch(photo)).blob();
    const path = `${newId()}.${blob.type === "image/jpeg" ? "jpg" : blob.type.split("/")[1]}`;
    const up = await storage.upload(path, blob, { contentType: blob.type });
    if (up.error) return false;
    const row = { ...item, description: item.description || null, photos: [storage.getPublicUrl(path).data.publicUrl], photos_ok: true, state: "draft" };
    const { data, error } = await supabase.from("items").insert(row).select("id");
    if (!error && data?.length) return true;
    await storage.remove([path]); // don't leave a photo with no item
    return false;
  }

  async function saveAll() {
    if (!photosOk) return setError("Tick that you can use these photos.");
    setError("");
    setBusy(true);
    let failed = 0;
    // one at a time, so a weak connection can keep up
    for (const item of left) {
      const key = keyOf(item);
      setSteps((s) => ({ ...s, [key]: "saving" }));
      const ok = await saveOne(item).catch(() => false);
      if (!ok) failed++;
      setSteps((s) => ({ ...s, [key]: ok ? "saved" : "failed" }));
    }
    setBusy(false);
    if (failed) return setError(`${failed} didn't save. Tap again to retry them.`);
    router.push("/admin/items?tab=draft");
    router.refresh();
  }

  return (
    <div className="mt-4 space-y-4 pb-6">
      <p className="text-[11px] text-text">Pick a pack file to add its items as drafts. Nothing shows in the app until you publish it.</p>
      <label className="inline-flex h-9 cursor-pointer items-center border border-line px-4 text-[11px] font-semibold text-heading focus-within:border-heading">
        {busy && !items.length ? "Opening…" : "Choose pack"}
        <input
          type="file"
          accept=".json,application/json"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            const file = e.target.files?.[0];
            e.target.value = ""; // so the same file can be picked again
            if (file) open(file);
          }}
        />
      </label>

      {items.length > 0 && (
        <>
          <ul className="space-y-2">
            {items.map((i) => (
              <li key={keyOf(i)} className="flex items-center gap-3 border-b border-line pb-2">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={i.photo} alt="" className="size-14 flex-none object-contain" />
                <span className="min-w-0 flex-1">
                  <b className="block truncate text-[12px] text-heading">{i.name}</b>
                  <small className="block truncate pt-0.5 text-[11px] text-text">
                    {i.brand} · {i.worlds.map(worldLabel).join(", ")}
                  </small>
                </span>
                <span aria-live="polite" className={`flex-none text-[11px] font-semibold ${steps[keyOf(i)] === "failed" ? "text-down" : "text-text"}`}>
                  {SAYS[steps[keyOf(i)]]}
                </span>
              </li>
            ))}
          </ul>
          {left.length > 0 || busy ? (
            <>
              <label className="flex items-start gap-2 text-[11px] text-heading">
                <input type="checkbox" checked={photosOk} onChange={(e) => setPhotosOk(e.target.checked)} disabled={busy} className="mt-0.5 size-4 flex-none accent-cobalt" />
                I took these photos or have permission to use them
              </label>
              <button type="button" disabled={busy} onClick={saveAll} className="h-9 w-full bg-accent text-[11px] font-semibold text-accent-text disabled:opacity-60">
                {busy ? `Saving ${at} of ${total}…` : `Add ${left.length} ${left.length === 1 ? "draft" : "drafts"}`}
              </button>
            </>
          ) : (
            <p className="text-[11px] text-heading">Everything in this pack is already added.</p>
          )}
        </>
      )}
      {error && (
        <p role="alert" className="text-[11px] text-down">
          {error}
        </p>
      )}
    </div>
  );
}
