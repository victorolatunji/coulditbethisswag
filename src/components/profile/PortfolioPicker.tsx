"use client";

import { useState } from "react";
import { PHOTO_MAX_MB, SOURCED_SIZE, shrinkPhoto } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";

export const PORTFOLIO_MAX = 9;

// Pieces sourced: square photo grid. Tap + to add (uploads to your own
// folder), tap × to remove. The links are saved with the rest of the form.
export function PortfolioPicker({ userId, value, onChange }: { userId: string; value: string[]; onChange: (v: string[]) => void }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function add(files: FileList | null) {
    if (!files?.length) return;
    const room = PORTFOLIO_MAX - value.length;
    const list = Array.from(files).slice(0, room);
    if (list.some((f) => !f.type.startsWith("image/"))) return setError("Photos only.");
    if (list.some((f) => f.size > PHOTO_MAX_MB * 1024 * 1024)) return setError(`Each photo must be under ${PHOTO_MAX_MB} MB.`);
    setError("");
    setBusy(true);
    const storage = createClient().storage.from("sourced");
    const added: string[] = [];
    for (const file of list) {
      const small = await shrinkPhoto(file, SOURCED_SIZE).catch(() => null);
      if (!small) {
        setError("Couldn't open a photo. Try a JPG or PNG.");
        break;
      }
      const path = `${userId}/${crypto.randomUUID()}.jpg`;
      const { error } = await storage.upload(path, small, { contentType: "image/jpeg" });
      if (error) {
        setError("A photo didn't upload. Try again.");
        break;
      }
      added.push(storage.getPublicUrl(path).data.publicUrl);
    }
    setBusy(false);
    onChange([...value, ...added]);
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
              onClick={() => onChange(value.filter((x) => x !== p))}
              aria-label="Remove photo"
              className="absolute right-0 top-0 grid size-7 place-items-center bg-black/60 text-[14px] text-white"
            >
              ×
            </button>
          </li>
        ))}
        {value.length < PORTFOLIO_MAX && (
          <li>
            <label className="grid aspect-square w-full cursor-pointer place-items-center border border-dashed border-line text-[20px] font-light text-heading">
              {busy ? <span className="text-[11px]">Uploading…</span> : "+"}
              <input type="file" accept="image/*" multiple className="sr-only" disabled={busy} onChange={(e) => add(e.target.files)} />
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
