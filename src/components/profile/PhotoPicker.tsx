"use client";

import { useEffect, useRef, useState } from "react";
import { createClient } from "@/lib/supabase/client";

// Your profile photo: tap to pick, it uploads to your own folder and the
// new link is handed back. The round photo is the same one shown on shopper
// cards and in deal chats.
export function PhotoPicker({
  userId,
  photo,
  name,
  onChange,
}: {
  userId: string;
  photo: string | null;
  name: string;
  onChange: (url: string | null) => void;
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
    if (file.size > 5 * 1024 * 1024) return setError("That photo is over 5 MB. Pick a smaller one.");
    setError("");
    setBusy(true);
    if (local.current) URL.revokeObjectURL(local.current);
    local.current = URL.createObjectURL(file);
    setPreview(local.current);
    const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
    const path = `${userId}/${crypto.randomUUID()}.${ext}`;
    const storage = createClient().storage.from("avatars");
    const { error } = await storage.upload(path, file, { contentType: file.type });
    setBusy(false);
    if (error) {
      setPreview(photo);
      return setError("Couldn't upload that photo. Try again.");
    }
    onChange(storage.getPublicUrl(path).data.publicUrl);
  }

  return (
    <div className="flex items-center gap-4">
      <span className="grid size-[72px] flex-none place-items-center overflow-hidden rounded-full bg-white text-[20px] font-bold text-cobalt">
        {preview ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={preview} alt="" className="size-full object-cover" />
        ) : (
          initials || "?"
        )}
      </span>
      <div className="min-w-0">
        <label className="inline-flex h-9 cursor-pointer items-center border border-heading px-3 text-[12.5px] font-semibold text-heading">
          <input type="file" accept="image/*" className="sr-only" disabled={busy} onChange={(e) => pick(e.target.files?.[0])} />
          {busy ? "Uploading…" : preview ? "Change photo" : "Add photo"}
        </label>
        {preview && !busy && (
          <button
            type="button"
            onClick={() => {
              setPreview(null);
              onChange(null);
            }}
            className="ml-2 h-9 px-2 text-[12px] text-text underline underline-offset-2"
          >
            Remove
          </button>
        )}
        {error && (
          <p role="alert" className="pt-1 text-[11.5px] text-down">
            {error}
          </p>
        )}
      </div>
    </div>
  );
}
