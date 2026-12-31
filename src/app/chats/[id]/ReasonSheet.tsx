"use client";

import { useEffect, useRef, useState } from "react";
import { PROBLEM_KINDS, type Choice } from "@/lib/chats";
import { newId } from "@/lib/new-id";
import { PIECE_SIZE, shrinkPhoto } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";
import { useFit } from "./useFit";

export type Result = PromiseLike<{ data?: unknown; error: { message: string } | null }>;

export type Sheet = {
  title: string;
  intro: string; // what happens, said plainly before anything is confirmed
  choices: Choice[];
  confirm: string;
  note?: { placeholder: string; max: number };
  photos?: boolean; // let the client add up to 5 photos
  run: (reason: string, note: string, photos: string[]) => Result;
};

const MAX_PHOTOS = 5;
const MAX_PHOTO_MB = 10;

// A client's problem after shipping: opens a case and puts the deal on hold
// until our team decides. It gives back the case's id.
// `tried`: problems we decided on already (that case can be reopened instead).
export const reportSheet = (dealId: string, tried: string[] = []): Sheet => ({
  title: "Report a problem",
  intro: "Tell us what's wrong. The deal is on hold until we decide.",
  choices: PROBLEM_KINDS.filter((k) => !tried.includes(k.id)),
  confirm: "Send report",
  note: { placeholder: "What happened? (optional)", max: 1000 },
  photos: true,
  run: (reason, note, photos) =>
    createClient().rpc("report_problem", { p_deal: dealId, p_kind: reason, p_note: note, p_photos: photos }),
});

// The box: what happens, a reason, maybe a note and photos, then confirm.
export function ReasonSheet({
  sheet,
  dealId,
  onClose,
  onDone,
  link,
}: {
  sheet: Sheet;
  dealId: string;
  onClose: () => void;
  onDone: (data?: unknown) => void;
  link?: { label: string; go: () => void }; // a small way out, under the buttons
}) {
  const { box } = useFit(); // phone: the box sits on the keyboard
  const only = sheet.choices.length === 1; // nothing to pick: the note says it
  const [reason, setReason] = useState(only ? sheet.choices[0].id : "");
  const [note, setNote] = useState("");
  const [files, setFiles] = useState<{ file: File; url: string }[]>([]);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const picked = sheet.choices.find((c) => c.id === reason);

  // free the photo previews when the box closes
  const filesRef = useRef(files);
  useEffect(() => {
    filesRef.current = files;
  }, [files]);
  useEffect(() => () => filesRef.current.forEach((f) => URL.revokeObjectURL(f.url)), []);

  function addPhotos(list: FileList | null) {
    if (!list) return;
    setError("");
    const next = [...files];
    for (const file of Array.from(list)) {
      if (next.length >= MAX_PHOTOS) {
        setError(`Up to ${MAX_PHOTOS} photos.`);
        break;
      }
      if (!file.type.startsWith("image/")) continue;
      if (file.size > MAX_PHOTO_MB * 1024 * 1024) {
        setError(`Each photo must be under ${MAX_PHOTO_MB} MB.`);
        continue;
      }
      next.push({ file, url: URL.createObjectURL(file) });
    }
    setFiles(next);
  }

  async function confirm() {
    if (!reason) return setError("Choose a reason.");
    if (only && note.trim().length < 3) return setError("Say why.");
    setBusy(true);
    setError("");

    // upload the photos first, into this deal's private folder
    const paths: string[] = [];
    if (files.length) {
      const storage = createClient().storage.from("report-photos");
      for (const { file } of files) {
        // made smaller first; the original if that fails
        const small = await shrinkPhoto(file, PIECE_SIZE).catch(() => null);
        const ext = small ? "jpg" : (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${dealId}/${newId()}.${ext}`;
        const { error } = await storage.upload(path, small ?? file, { contentType: small ? "image/jpeg" : file.type });
        if (error) {
          setBusy(false);
          return setError("A photo didn't upload. Check your connection and try again.");
        }
        paths.push(path);
      }
    }

    const { data, error } = await sheet.run(reason, note.trim(), paths);
    setBusy(false);
    if (error) return setError(error.message);
    onDone(data);
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" role="dialog" aria-modal="true" aria-label={sheet.title} style={box ? { top: box.top, height: box.height, bottom: "auto" } : undefined}>
      <div
        className="max-h-[90%] w-full max-w-[440px] overflow-y-auto bg-card p-4 text-card-text"
        style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))" }}
      >
        <h2 className="text-[13px] font-semibold text-card-heading">{sheet.title}</h2>
        <p className="mt-1 text-[11px] text-card-muted">{sheet.intro}</p>

        {!only && (
          <fieldset className="mt-3 space-y-1.5">
            <legend className="pb-1 text-[10px] font-medium uppercase text-card-muted">Reason</legend>
            {sheet.choices.map((c) => (
              <label
                key={c.id}
                className={`flex cursor-pointer items-center gap-2.5 border px-3 py-2 text-[11px] ${reason === c.id ? "border-card-accent" : "border-card-muted/25"}`}
              >
                <input
                  type="radio"
                  name="reason"
                  value={c.id}
                  checked={reason === c.id}
                  onChange={() => setReason(c.id)}
                  className="accent-[var(--card-accent)]"
                />
                {c.label}
              </label>
            ))}
          </fieldset>
        )}

        {/* exactly what this choice means */}
        {picked?.outcome && <p className="mt-2 bg-surface px-3 py-2 text-[11px] font-medium text-surface-text">{picked.outcome}</p>}

        {sheet.note && (
          <textarea
            rows={2}
            maxLength={sheet.note.max}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={sheet.note.placeholder}
            className="mt-2 w-full border border-card-muted/30 bg-transparent px-3 py-2 text-[12px] outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]"
          />
        )}

        {sheet.photos && (
          <div className="mt-2">
            <p className="text-[10px] font-medium uppercase text-card-muted">
              Photos ({files.length}/{MAX_PHOTOS})
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {files.map((f, i) => (
                <div key={f.url} className="relative size-12 overflow-hidden bg-card-muted/15">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt="" className="size-full object-cover" />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => {
                      URL.revokeObjectURL(f.url);
                      setFiles(files.filter((_, j) => j !== i));
                    }}
                    className="absolute right-0 top-0 grid size-5 place-items-center bg-black/70 text-[11px] text-white"
                  >
                    ×
                  </button>
                </div>
              ))}
              {files.length < MAX_PHOTOS && (
                <label className="grid size-12 cursor-pointer place-items-center border border-dashed border-card-muted/40 text-[14px] text-card-muted">
                  +
                  <input
                    type="file"
                    accept="image/*"
                    multiple
                    className="sr-only"
                    aria-label="Add photos"
                    onChange={(e) => {
                      addPhotos(e.target.files);
                      e.target.value = "";
                    }}
                  />
                </label>
              )}
            </div>
            <p className="pt-1 text-[10px] text-card-muted">Show the problem clearly: tags, stitching, damage, the box.</p>
          </div>
        )}

        {error && <p className="mt-2 text-[11px] text-card-down">{error}</p>}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="h-9 border border-card-accent text-[11px] font-semibold text-card-heading">
            Go back
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirm}
            className="h-9 bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60"
          >
            {busy ? "One moment…" : sheet.confirm}
          </button>
        </div>
        {link && (
          <button type="button" disabled={busy} onClick={link.go} className="mt-2 block h-7 w-full text-[11px] font-semibold text-card-muted underline underline-offset-2">
            {link.label}
          </button>
        )}
      </div>
    </div>
  );
}
