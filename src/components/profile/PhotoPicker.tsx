"use client";

import { useEffect, useRef, useState } from "react";
import { newId } from "@/lib/new-id";
import { AVATAR_SIZE, PHOTO_MAX_MB, shrinkPhoto } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";

// Your profile photo: tap to pick, it uploads to your own folder and the
// new link is handed back. The round photo is the same one shown on shopper
// cards and in deal chats.
export function PhotoPicker({
  userId,
  photo,
  name,
  onChange,
  onBusy,
}: {
  userId: string;
  photo: string | null;
  name: string;
  onChange: (url: string | null) => void;
  onBusy: (busy: boolean) => void; // uploading: hold Save until it's in
}) {
  const [preview, setPreview] = useState<string | null>(photo);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const local = useRef<string | null>(null);
  useEffect(() => () => {
    if (local.current) URL.revokeObjectURL(local.current);
  }, []);

  const initials = name
    .split(" ")
    .map((p) => p[0])
    .join("")
    .slice(0, 2)
    .toUpperCase();

  async function pick(file: File | undefined) {
    if (!file) return;
    if (!file.type.startsWith("image/")) return setError("Pick a photo.");
    if (file.size > PHOTO_MAX_MB * 1024 * 1024) return setError(`That photo is over ${PHOTO_MAX_MB} MB. Pick a smaller one.`);
    setError("");
    setBusy(true);
    onBusy(true);
    if (local.current) URL.revokeObjectURL(local.current);
    local.current = URL.createObjectURL(file);
    setPreview(local.current);
    const small = await shrinkPhoto(file, AVATAR_SIZE).catch(() => null);
    if (!small) {
      setBusy(false);
      onBusy(false);
      setPreview(photo);
      return setError("Couldn't open that photo. Try a JPG or PNG.");
    }
    const path = `${userId}/${newId()}.jpg`;
    const storage = createClient().storage.from("avatars");
    const { error } = await storage.upload(path, small, { contentType: "image/jpeg" });
    setBusy(false);
    onBusy(false);
    if (error) {
      setPreview(photo);
      return setError("Couldn't upload that photo. Try again.");
    }
    const url = storage.getPublicUrl(path).data.publicUrl;
    setPreview(url);
    onChange(url);
  }

  return (
    <div className="flex items-center gap-4">
      <span className="grid size-14 flex-none place-items-center overflow-hidden rounded-full bg-white text-[14px] font-bold text-cobalt">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          initials || "?"
        )}
      </span>
      <div className="min-w-0">
        <label className="inline-flex h-8 cursor-pointer items-center border border-heading px-3 text-[11px] font-semibold text-heading">
          <input
            type="file"
            accept="image/*"
            className="sr-only"
            disabled={busy}
            onChange={(e) => {
              const file = e.target.files?.[0];
              e.target.value = ""; // so the same photo can be picked again
              pick(file);
            }}
          />
          {busy ? "Uploading…" : preview ? "Change photo" : "Add photo"}
        </label>
        {preview && !busy && (
          <button
            type="button"
            onClick={() => {
              setPreview(null);
              onChange(null);
            }}
            className="ml-2 h-8 px-2 text-[11px] text-text underline underline-offset-2"
          >
            Remove
          </button>
        )}
        {error && (
          <p role="alert" className="pt-1 text-[11px] text-down">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
