"use client";

import { guessKind, kindOf, KINDS, type Kind } from "@/lib/kinds";
import { useRouter } from "next/navigation";
import { useLayoutEffect, useRef, useState } from "react";
import { input, label } from "@/components/profile/form";
import type { ItemStatus } from "@/components/ui/StatusPill";
import { parseSizes, SIZES_MAX, type Item, type ItemState } from "@/lib/items";
import { itemWorlds, WORLDS } from "@/lib/catalog";
import { createClient } from "@/lib/supabase/client";
import { ItemPhotos } from "./ItemPhotos";

const STATUSES: { id: ItemStatus; label: string }[] = [
  { id: "sourceable", label: "Sourceable" },
  { id: "rare", label: "Rare" },
  { id: "resale", label: "Resale" },
];

const outline = "h-9 border border-line text-[11px] font-semibold text-heading disabled:opacity-60";
const solid = "h-9 bg-accent text-[11px] font-semibold text-accent-text disabled:opacity-60";

// the file's path in storage, from its public link
const pathOf = (url: string) => url.split("/object/public/items/")[1];

// Add or edit an item. Nothing shows in the app until it's published.
export function ItemForm({ item }: { item?: Item }) {
  const [round, setRound] = useState(0); // a new number starts an empty form
  return <Fields key={round} item={item} onAdded={() => setRound((n) => n + 1)} />;
}

function Fields({ item, onAdded }: { item?: Item; onAdded: () => void }) {
  const router = useRouter();
  const saved = useRef(false);
  const [photos, setPhotos] = useState(item?.photos ?? []);
  const [photosOk, setPhotosOk] = useState(item?.photosOk ?? false);
  const [name, setName] = useState(item?.name ?? "");
  const [brand, setBrand] = useState(item?.brand ?? "");
  const [world, setWorld] = useState(item?.world ?? "");
  const [worlds, setWorlds] = useState(item?.worlds ?? []); // all of them, the main one too
  const [status, setStatus] = useState<ItemStatus>(item?.status ?? "sourceable");
  const [sizes, setSizes] = useState((item?.sizes ?? []).join(", "));
  const [kind, setKind] = useState<Kind | "">(item?.kindSet ? item.kind : ""); // "" = our guess
  const [description, setDescription] = useState(item?.description ?? "");
  const [released, setReleased] = useState(item?.released ? String(item.released) : "");
  const [model, setModel] = useState(item?.model ?? "");
  const [designer, setDesigner] = useState(item?.designer ?? "");
  const [colour, setColour] = useState(item?.colour ?? "");
  const [onHome, setOnHome] = useState(item?.onHome ?? false);
  const [onHeat, setOnHeat] = useState(item?.onHeat ?? false);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const busy = uploading || saving;
  const state = item?.state ?? "draft";
  const isNew = !item;

  // Next keeps a page you leave in memory, with everything typed in it. So
  // after a save: empty the Add form, and wake up the buttons on Edit.
  useLayoutEffect(
    () => () => {
      if (!saved.current) return;
      saved.current = false;
      if (isNew) onAdded();
      else setSaving(false);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only when leaving the page
    [],
  );

  async function save(next: ItemState) {
    const sizeList = parseSizes(sizes);
    if (name.trim().length < 2) return setError("Add the item name.");
    if (!brand.trim()) return setError("Add the brand.");
    if (!world) return setError("Pick a main world.");
    if (sizeList.length > SIZES_MAX) return setError(`Up to ${SIZES_MAX} sizes.`);
    if (released.trim() && !/^(18|19|20)\d\d$/.test(released.trim())) return setError("Year looks like 1989.");
    if (next === "published" && !photos.length) return setError("Add a photo to publish.");
    if (next === "published" && !photosOk) return setError("Tick that you can use these photos.");
    setSaving(true);
    setError("");
    const supabase = createClient();
    const row = {
      name: name.trim(),
      brand: brand.trim(),
      world,
      worlds: [world, ...worlds.filter((w) => w !== world)],
      status,
      sizes: sizeList,
      kind: kind || null,
      description: description.trim() || null,
      released: released.trim() ? Number(released) : null,
      model: model.trim() || null,
      designer: designer.trim() || null,
      colour: colour.trim() || null,
      photos,
      photos_ok: photosOk,
      on_home: onHome,
      on_heat: onHeat,
      state: next,
    };
    // select() so a save the database quietly refused counts as failed
    const { data, error } = item
      ? await supabase.from("items").update(row).eq("id", item.id).select("id")
      : await supabase.from("items").insert(row).select("id");
    if (error || !data?.length) {
      setSaving(false);
      return setError("Couldn't save. Try again.");
    }
    // clear out photos that were taken off
    const gone = (item?.photos ?? []).filter((p) => !photos.includes(p)).map(pathOf).filter(Boolean);
    if (gone.length) await supabase.storage.from("items").remove(gone);
    saved.current = true;
    router.push(`/admin/items?tab=${next}`);
    router.refresh();
  }

  async function remove() {
    if (!item) return;
    if (!confirm("Delete this item for good? To take it down for now, use Hide.")) return;
    setSaving(true);
    setError("");
    const supabase = createClient();
    const { data, error } = await supabase.from("items").delete().eq("id", item.id).select("id");
    if (error || !data?.length) {
      setSaving(false);
      return setError("Couldn't delete. Try again.");
    }
    const files = [...new Set([...item.photos, ...photos])].map(pathOf).filter(Boolean);
    if (files.length) await supabase.storage.from("items").remove(files);
    router.push(`/admin/items?tab=${item.state}`);
    router.refresh();
  }

  return (
    <form
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        save(state); // Enter keeps it where it is; publishing is always its own tap
      }}
      className="mt-4 space-y-4 pb-6"
    >
      <div>
        <p className={`${label} pb-1`}>Photos</p>
        <ItemPhotos value={photos} onChange={setPhotos} onBusy={setUploading} />
        <label className="mt-2 flex items-start gap-2 text-[11px] text-heading">
          <input type="checkbox" checked={photosOk} onChange={(e) => setPhotosOk(e.target.checked)} className="mt-0.5 size-4 flex-none accent-cobalt" />
          I took these photos or have permission to use them
        </label>
      </div>

      <label className={`${label} block`}>
        Item name
        <input value={name} onChange={(e) => setName(e.target.value)} maxLength={120} className={`${input} mt-1 normal-case`} />
      </label>
      <label className={`${label} block`}>
        Brand
        <input value={brand} onChange={(e) => setBrand(e.target.value)} maxLength={80} className={`${input} mt-1 normal-case`} />
      </label>
      <label className={`${label} block`}>
        Main world
        <select
          value={world}
          onChange={(e) => {
            const main = e.target.value;
            setWorld(main);
            setWorlds(itemWorlds(main, worlds.filter((w) => w !== world)));
          }}
          className={`${input} mt-1 bg-bg normal-case`}
        >
          <option value="">Pick one</option>
          {WORLDS.map((w) => (
            <option key={w.id} value={w.id}>
              {w.label}
            </option>
          ))}
        </select>
      </label>
      {world && (
        <div>
          <p className={`${label} pb-1`}>Also in</p>
          <ul className="flex flex-wrap gap-1.5">
            {WORLDS.filter((w) => w.id !== world).map((w) => {
              const on = worlds.includes(w.id);
              return (
                <li key={w.id}>
                  <button
                    type="button"
                    aria-pressed={on}
                    onClick={() => setWorlds(on ? worlds.filter((x) => x !== w.id) : w.id === "sneakers" ? itemWorlds(world, [...worlds, w.id]) : [...worlds, w.id])}
                    className={`h-7 px-3 text-[11px] ${on ? "bg-accent font-bold text-accent-text" : "border border-line font-medium text-text hover:text-heading"}`}
                  >
                    {w.label}
                  </button>
                </li>
              );
            })}
          </ul>
        </div>
      )}

      <div>
        <p className={`${label} pb-1`}>Status</p>
        <div className="grid grid-cols-3 border border-line">
          {STATUSES.map((s) => (
            <button
              key={s.id}
              type="button"
              aria-pressed={status === s.id}
              onClick={() => setStatus(s.id)}
              className={`h-9 text-[11px] font-semibold ${status === s.id ? "bg-accent text-accent-text" : "text-heading"}`}
            >
              {s.label}
            </button>
          ))}
        </div>
      </div>

      <label className={`${label} block`}>
        What is it?
        <select value={kind} onChange={(e) => setKind(e.target.value as Kind | "")} className={`${input} mt-1 normal-case`}>
          <option value="">Guess: {kindOf(guessKind(name, world, worlds))?.label}</option>
          {KINDS.map((k) => (
            <option key={k.id} value={k.id}>
              {k.label}
            </option>
          ))}
        </select>
        <span className="mt-0.5 block text-[10px] normal-case text-text/70">Sets the size hint when people request it.</span>
      </label>
      <label className={`${label} block`}>
        Sizes people can request
        <input value={sizes} onChange={(e) => setSizes(e.target.value)} placeholder="S, M, L, XL" className={`${input} mt-1 normal-case`} />
      </label>
      <label className={`${label} block`}>
        Description
        <textarea
          rows={4}
          value={description}
          onChange={(e) => setDescription(e.target.value)}
          maxLength={1000}
          className="mt-1 w-full border border-line bg-transparent px-3 py-2 text-[12px] normal-case text-heading outline-none focus:border-heading md:text-[12px]"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        <label className={`${label} block`}>
          Year released
          <input value={released} onChange={(e) => setReleased(e.target.value)} inputMode="numeric" maxLength={4} className={`${input} mt-1 normal-case`} />
        </label>
        <label className={`${label} block`}>
          Colour
          <input value={colour} onChange={(e) => setColour(e.target.value)} maxLength={80} className={`${input} mt-1 normal-case`} />
        </label>
        <label className={`${label} block`}>
          Model
          <input value={model} onChange={(e) => setModel(e.target.value)} maxLength={80} className={`${input} mt-1 normal-case`} />
        </label>
        <label className={`${label} block`}>
          Designer
          <input value={designer} onChange={(e) => setDesigner(e.target.value)} maxLength={80} className={`${input} mt-1 normal-case`} />
        </label>
      </div>
      <label className="flex items-center gap-2 text-[11px] text-heading">
        <input type="checkbox" checked={onHome} onChange={(e) => setOnHome(e.target.checked)} className="size-4 flex-none accent-cobalt" />
        Show on Home
      </label>
      <label className="flex items-center gap-2 text-[11px] text-heading">
        <input type="checkbox" checked={onHeat} onChange={(e) => setOnHeat(e.target.checked)} className="size-4 flex-none accent-cobalt" />
        Show on Heat
      </label>

      {error && (
        <p role="alert" className="text-[11px] text-down">
          {error}
        </p>
      )}

      <div className="grid grid-cols-2 gap-2">
        {state === "published" ? (
          <>
            <button type="button" disabled={busy} onClick={() => save("hidden")} className={outline}>
              Hide
            </button>
            <button type="submit" disabled={busy} className={solid}>
              {saving ? "Saving…" : "Save changes"}
            </button>
          </>
        ) : (
          <>
            <button type="submit" disabled={busy} className={outline}>
              {state === "hidden" ? "Save" : "Save draft"}
            </button>
            <button type="button" disabled={busy} onClick={() => save("published")} className={solid}>
              {saving ? "Saving…" : "Approve and publish"}
            </button>
          </>
        )}
      </div>
      {item && (
        <button type="button" disabled={busy} onClick={remove} className="text-[11px] font-medium text-down underline underline-offset-2 disabled:opacity-60">
          Delete item
        </button>
      )}
    </form>
  );
}
