import { newId } from "@/lib/new-id";
import { PHOTO_MAX_MB, PIECE_SIZE, shrinkPhoto } from "@/lib/photos";
import { FILE_MAX_MB } from "@/lib/receipts";
import { createClient } from "@/lib/supabase/client";

// One photo or PDF for our team, into the deal's own private folder.

// what's wrong with the file, or null
export function badProof(file: File, name: string) {
  if (file.type !== "application/pdf" && !file.type.startsWith("image/")) return `${name} has to be a photo or a PDF.`;
  if (file.size > PHOTO_MAX_MB * 1048576) return `That file is too big (${PHOTO_MAX_MB} MB at most).`;
  return null;
}

export async function uploadProof(deal: string, file: File): Promise<{ path: string } | { error: string }> {
  const pdf = file.type === "application/pdf";
  const small = pdf ? null : await shrinkPhoto(file, PIECE_SIZE).catch(() => null);
  const body = small ?? file;
  if (body.size > FILE_MAX_MB * 1048576) return { error: `That file is too big (${FILE_MAX_MB} MB at most).` };
  const ext = pdf ? "pdf" : small ? "jpg" : (body.type.split("/")[1] ?? "jpg").replace(/[^a-z0-9]/g, "");
  const path = `${deal}/${newId()}.${ext}`;
  const { error } = await createClient()
    .storage.from("receipts")
    .upload(path, body, { contentType: small ? "image/jpeg" : body.type });
  return error ? { error: "It didn't upload. Check your connection and try again." } : { path };
}
