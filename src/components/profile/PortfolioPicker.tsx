"use client";

import { useState } from "react";
import { newId } from "@/lib/new-id";
import { PHOTO_MAX_MB, SOURCED_SIZE, shrinkPhoto } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";

export const PORTFOLIO_MAX = 9;

// Pieces sourced: square photo grid. Tap + to add (uploads to your own
// folder), tap × to remove. The links are saved with the rest of the form.
export function PortfolioPicker({
  userId,
  value,
  onChange,
  onBusy,
}: {
  userId: string;
  value: string[];
  onChange: (update: (v: string[]) => string[]) => void;
  onBusy: (busy: boolean) => void; // uploading: hold Save until they're in
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(list: File[]) {
    if (!list.length) return;
    if (list.length > PORTFOLIO_MAX - value.length) return setError(`Up to ${PORTFOLIO_MAX} photos.`);
    if (list.some((f) => !f.type.startsWith("image/"))) return setError("Photos only.");
    if (list.some((f) => f.size > PHOTO_MAX_MB * 1024 * 1024)) return setError(`Each photo must be under ${PHOTO_MAX_MB} MB.`);
    setError("");
    setBusy(true);
    onBusy(true);
    const storage = createClient().storage.from("sourced");
    const added: string[] = [];
    for (const file of list) {
      const small = await shrinkPhoto(file, SOURCED_SIZE).catch(() => null);
      if (!small) {
        setError("Couldn't open a photo. Try a JPG or PNG.");
        break;
      }
      const path = `${userId}/${newId()}.jpg`;
      const { error } = await storage.upload(path, small, { contentType: "image/jpeg" });
      if (error) {
        setError("A photo didn't upload. Try again.");
        break;
      }
      added.push(storage.getPublicUrl(path).data.publicUrl);
    }
    setBusy(false);
    onBusy(false);
    onChange((v) => [...v, ...added]);
  }

  return (
    <div>
      <ul className="grid grid-cols-4 gap-1.5">
        {value.map((p) => (
          <li key={p} className="relative">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={p} alt="Piece sourced" className="aspect-square w-full object-cover" />
            <button
              type="button"
              onClick={() => onChange((v) => v.filter((x) => x !== p))}
              aria-label="Remove photo"
              className="absolute right-0 top-0 grid size-7 place-items-center bg-black/60 text-[13px] text-white"
            >
              ×
            </button>
          </li>
        ))}
        {value.length < PORTFOLIO_MAX && (
          <li>
            <label className="grid aspect-square w-full cursor-pointer place-items-center border border-dashed border-line text-[16px] font-light text-heading">
              {busy ? <span className="text-[11px]">Uploading…</span> : "+"}
              <input
                type="file"
                accept="image/*"
                multiple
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
      <p className="pt-1 text-[10px] text-text/70">
        {value.length}/{PORTFOLIO_MAX}
      </p>
      {error && (
        <p role="alert" className="text-[11px] text-down">
          {error}
        </p>
      )}
    </div>
  );
}
