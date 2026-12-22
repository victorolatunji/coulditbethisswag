"use client";

import { useState } from "react";
import { PHOTO_MAX_MB, PIECE_SIZE, shrinkPhoto } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";
import { PHOTOS_MAX } from "@/lib/items";
import { DEMO_NOTE, useDemo } from "../demo";

const TYPES = ["image/jpeg", "image/png", "image/webp"];

// An item's photos: the first is the cover. + adds, × removes. Links are
// saved with the rest of the form.
export function ItemPhotos({ value, onChange, onBusy }: { value: string[]; onChange: (update: (v: string[]) => string[]) => void; onBusy: (busy: boolean) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const demo = useDemo();

  async function add(files: File[]) {
    if (!files.length) return;
    if (demo) return setError(DEMO_NOTE);
    if (files.length > PHOTOS_MAX - value.length) return setError(`Up to ${PHOTOS_MAX} photos.`);
    if (files.some((f) => !TYPES.includes(f.type))) return setError("Use JPG, PNG or WebP photos.");
    if (files.some((f) => f.size > PHOTO_MAX_MB * 1024 * 1024)) return setError(`Each photo must be under ${PHOTO_MAX_MB} MB.`);
    setError("");
    setBusy(true);
    onBusy(true);
    const storage = createClient().storage.from("items");
    const added: string[] = [];
    for (const file of files) {
      const small = await shrinkPhoto(file, PIECE_SIZE).catch(() => null);
      if (!small) {
        setError("Couldn't open a photo. Try another one.");
        break;
      }
      const path = `${crypto.randomUUID()}.jpg`;
      const { error } = await storage.upload(path, small, { contentType: "image/jpeg" });
      if (error) {
        setError("A photo didn't upload. Try again.");
        break;
      }
      added.push(storage.getPublicUrl(path).data.publicUrl);
    }
    onChange((v) => [...v, ...added]);
    setBusy(false);
    onBusy(false);
  }

  return (
    <div>
      <ul className="grid grid-cols-3 gap-1.5">
        {value.map((p, i) => (
          <li key={p} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p} alt={`Photo ${i + 1}`} className="aspect-square w-full bg-plate object-cover" />
            <button
              type="button"
              onClick={() => onChange((v) => v.filter((x) => x !== p))}
              aria-label={`Remove photo ${i + 1}`}
              className="absolute right-0 top-0 grid size-8 place-items-center bg-black/60 text-[15px] text-white"
            >
              ×
            </button>
            {i === 0 ? (
              <span className="absolute bottom-0 left-0 bg-cobalt px-2 py-1 text-[10.5px] font-bold text-white">Cover</span>
            ) : (
              <button
                type="button"
                onClick={() => onChange((v) => [p, ...v.filter((x) => x !== p)])}
                className="absolute bottom-0 left-0 bg-black/60 px-2 py-1 text-[10.5px] font-semibold text-white"
              >
                Make cover
              </button>
            )}
          </li>
        ))}
        {value.length < PHOTOS_MAX && (
          <li>
            <label className="grid aspect-square w-full cursor-pointer place-items-center border border-dashed border-line text-[26px] font-light text-heading focus-within:border-heading">
              {busy ? <span className="text-[12px]">Uploading…</span> : "+"}
              <input
                type="file"
                accept={TYPES.join(",")}
                multiple
                aria-label="Add photos"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const files = Array.from(e.target.files ?? []);
                  e.target.value = ""; // so the same photo can be picked again
                  add(files);
                }}
              />
            </label>
          </li>
        )}
      </ul>
      {error && (
        <p role="alert" className="pt-1 text-[12px] text-down">
          {error}
        </p>
      )}
    </div>
  );
}
