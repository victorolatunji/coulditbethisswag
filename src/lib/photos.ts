import type { createClient } from "@/lib/supabase/client";

// Photos are made smaller on the person's device before they upload, so
// they load fast and storage doesn't fill up.

export const AVATAR_SIZE = 512; // longest side, in pixels
export const PIECE_SIZE = 1600;
export const SOURCED_SIZE = 1200; // a shopper's "pieces sourced" photos: about 150 to 300 KB each
export const PHOTO_MAX_MB = 25; // the photo they pick; what we save is far smaller

// The photo as a JPG no bigger than `max` on its longest side. Throws if
// the browser can't open it (HEIC photos outside Safari, for example).
// `keepClear`: a cut-out keeps its see-through background (saved as WebP,
// or PNG where the browser can't make WebP).
export async function shrinkPhoto(file: File, max: number, keepClear = false): Promise<Blob> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("no canvas");
  ctx.imageSmoothingQuality = "high";
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  const clear = keepClear && file.type !== "image/jpeg" && hasClearPixels(ctx, canvas.width, canvas.height);
  if (!clear) {
    // see-through photos get a white background, painted behind them
    ctx.globalCompositeOperation = "destination-over";
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }
  const blob = await new Promise<Blob | null>((done) => canvas.toBlob(done, clear ? "image/webp" : "image/jpeg", 0.85));
  if (!blob) throw new Error("no photo");
  return blob;
}

function hasClearPixels(ctx: CanvasRenderingContext2D, width: number, height: number) {
  const { data } = ctx.getImageData(0, 0, width, height);
  for (let i = 3; i < data.length; i += 4) if (data[i] < 250) return true;
  return false;
}

// After a new profile photo is saved: clear every other photo out of the
// person's own folder. Nothing breaks if it fails, so it stays quiet.
export async function clearOldAvatars(supabase: ReturnType<typeof createClient>, userId: string, keep: string | null) {
  const storage = supabase.storage.from("avatars");
  const { data } = await storage.list(userId, { limit: 100 });
  const old = (data ?? []).map((f) => `${userId}/${f.name}`).filter((path) => !keep?.endsWith(`/${path}`));
  if (old.length) await storage.remove(old);
}
