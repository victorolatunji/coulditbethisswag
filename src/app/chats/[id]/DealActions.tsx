"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import {
  ANSWER_HOURS,
  CLIENT_CANCEL_REASONS,
  DECLINE_REASONS,
  END_LABELS,
  PROBLEM_KINDS,
  SHOPPER_CANCEL_REASONS,
  timeLeft,
  type Choice,
  type DealChat,
} from "@/lib/chats";
import { createClient } from "@/lib/supabase/client";

type Result = PromiseLike<{ error: { message: string } | null }>;

type Sheet = {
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

// a clearly-a-button outline button, full width, in its own padded strip
const outline =
  "h-9 w-full border border-card-accent text-[12.5px] font-semibold text-card-heading disabled:opacity-60";
const line = "border-t border-card-muted/15 px-3 py-2 text-[12px]";

// Everything about ending a deal early or reporting a problem, under the
// pinned deal. Which options show depends on who you are and the stage;
// nobody can cancel once a deal has shipped. Each one opens a box that says
// exactly what happens and asks for a reason before anything is done.
export function DealActions({ chat }: { chat: DealChat }) {
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (chat.status !== "active") return null;

  const supabase = createClient();
  const shipped = chat.stage >= 3;
  const isClient = chat.myRole === "client";
  const waiting = !!chat.cancelRequest;
  const reviewing = chat.review === "waiting";
  const left = chat.cancelRequestedAt ? timeLeft(chat.cancelRequestedAt, ANSWER_HOURS) : "";

  // a one-tap action with a plain confirm first
  async function act(question: string, run: () => Result) {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError("");
    const { error } = await run();
    setBusy(false);
    if (error) setError(error.message);
    else router.refresh();
  }

  // the main option for this person right now
  let open: Sheet | null = null;
  let openLabel = "";
  if (!shipped && isClient && chat.stage === 0) {
    openLabel = "Cancel deal";
    open = {
      title: "Cancel this deal?",
      intro: "This ends the deal now and you get a full refund. The chat closes.",
      choices: CLIENT_CANCEL_REASONS,
      confirm: "Cancel deal",
      run: (reason) => supabase.rpc("cancel_deal", { p_deal: chat.id, p_reason: reason }),
    };
  } else if (!shipped && isClient && !waiting && !reviewing && !chat.requestedThisStage) {
    openLabel = "Request cancel";
    open = {
      title: "Ask to cancel?",
      intro: `Your shopper has started sourcing, so they need to agree. They have ${ANSWER_HOURS} hours to answer, or the deal cancels automatically with a full refund. If they decline, it carries on. You can ask once per stage.`,
      choices: CLIENT_CANCEL_REASONS,
      confirm: "Send request",
      run: (reason) => supabase.rpc("request_cancel", { p_deal: chat.id, p_reason: reason }),
    };
  } else if (!shipped && !isClient && !waiting && !reviewing) {
    openLabel = "Can't complete this deal";
    open = {
      title: "End this deal?",
      intro: "Only for these two reasons. Either way the deal ends and the client gets a full refund.",
      choices: SHOPPER_CANCEL_REASONS,
      confirm: "End deal",
      run: (reason) => supabase.rpc("cancel_deal", { p_deal: chat.id, p_reason: reason }),
    };
  } else if (shipped && isClient && !chat.report) {
    openLabel = "Report a problem";
    open = {
      title: "Report a problem",
      intro:
        "Shipped deals can't be cancelled. Tell us what's wrong and our team will review it. The deal is on hold and the shopper isn't paid until we decide.",
      choices: PROBLEM_KINDS,
      confirm: "Send report",
      note: { placeholder: "What happened? (optional)", max: 1000 },
      photos: true,
      run: (reason, note, photos) =>
        supabase.rpc("report_problem", { p_deal: chat.id, p_kind: reason, p_note: note, p_photos: photos }),
    };
  }

  const decline: Sheet = {
    title: "Decline the cancel request?",
    intro: "Tell the client why. It's posted in the chat and the deal carries on. The client can ask our team to review it.",
    choices: DECLINE_REASONS,
    confirm: "Decline",
    note: { placeholder: "A short note for the client (optional)", max: 300 },
    run: (reason, note) =>
      supabase.rpc("answer_cancel", { p_deal: chat.id, p_accept: false, p_reason: reason, p_note: note }),
  };

  const canEscalate = isClient && !shipped && chat.declined && !waiting && chat.review === "none";

  return (
    <>
      {/* a cancel request, waiting for the shopper */}
      {waiting && !isClient && (
        <div className={line}>
          <p className="font-semibold">The client asked to cancel.</p>
          <p className="text-[11px] text-card-muted">
            The deal is paused until you answer. Answer within {left}, or it cancels automatically with a full refund.
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                act("Agree to cancel? The deal ends and the client is refunded.", () =>
                  supabase.rpc("answer_cancel", { p_deal: chat.id, p_accept: true }),
                )
              }
              className="h-8 bg-card-accent text-[12px] font-semibold text-card-accent-text disabled:opacity-60"
            >
              Agree
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSheet(decline)}
              className="h-8 border border-card-accent text-[12px] font-semibold text-card-heading disabled:opacity-60"
            >
              Decline
            </button>
          </div>
        </div>
      )}
      {waiting && isClient && (
        <div className={line}>
          <p className="text-card-muted">
            Cancel request sent. The deal is paused until the shopper answers. If they don&apos;t answer within {left}, it cancels
            automatically with a full refund.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              act("Withdraw your cancel request? The deal carries on, and you can't ask again at this stage.", () =>
                supabase.rpc("withdraw_cancel", { p_deal: chat.id }),
              )
            }
            className="mt-1.5 h-8 border border-card-accent px-3 text-[12px] font-semibold text-card-heading disabled:opacity-60"
          >
            Withdraw request
          </button>
        </div>
      )}

      {/* our team is reviewing a declined cancel */}
      {reviewing && (
        <p className={`${line} text-card-muted`}>
          Our team is reviewing the cancel request. The deal is paused until we decide.
        </p>
      )}

      {/* after a decline: ask our team to review, once */}
      {canEscalate && (
        <div className="border-t border-card-muted/15 p-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              act(
                "Ask our team to review? The deal is paused while we look at it, and we decide whether it's cancelled. You can only ask once.",
                () => supabase.rpc("escalate_cancel", { p_deal: chat.id }),
              )
            }
            className={outline}
          >
            Ask our team to review the decline
          </button>
        </div>
      )}

      {open && (
        <div className="border-t border-card-muted/15 p-2">
          <button type="button" onClick={() => setSheet(open)} className={outline}>
            {openLabel}
          </button>
        </div>
      )}
      {!open && !waiting && !reviewing && isClient && !shipped && chat.requestedThisStage && (
        <p className={`${line} text-card-muted`}>You&apos;ve asked to cancel at this stage. You can ask again at the next one.</p>
      )}

      {/* the report and its photos */}
      {chat.report && <ReportBox chat={chat} />}

      {error && <p className={`${line} text-card-down`}>{error}</p>}

      {sheet && (
        <ReasonSheet
          sheet={sheet}
          dealId={chat.id}
          onClose={() => setSheet(null)}
          onDone={() => {
            setSheet(null);
            router.refresh();
          }}
        />
      )}
    </>
  );
}

// The problem report: what it is, where it's at, and its photos.
function ReportBox({ chat }: { chat: DealChat }) {
  const report = chat.report!;
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    if (!report.photos.length) return;
    let live = true;
    createClient()
      .storage.from("report-photos")
      .createSignedUrls(report.photos, 3600)
      .then(({ data }) => {
        if (live && data) setUrls(data.map((d) => d.signedUrl).filter(Boolean) as string[]);
      });
    return () => {
      live = false;
    };
  }, [report.photos]);

  const status =
    report.status === "open"
      ? "Being reviewed"
      : report.status === "refunded"
        ? "Full refund"
        : report.status === "part_refunded"
          ? "Part refund"
          : "No refund";

  return (
    <div className={line}>
      <p className="font-semibold">
        Problem: {END_LABELS[report.kind] ?? "Other"} · <span className="text-card-muted">{status}</span>
      </p>
      {urls.length > 0 && (
        <div className="mt-1.5 flex gap-1.5">
          {urls.map((u) => (
            <a key={u} href={u} target="_blank" rel="noreferrer" className="size-12 flex-none overflow-hidden bg-card-muted/15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="Report photo" className="size-full object-cover" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}

// The box: what happens, a reason, maybe a note and photos, then confirm.
function ReasonSheet({
  sheet,
  dealId,
  onClose,
  onDone,
}: {
  sheet: Sheet;
  dealId: string;
  onClose: () => void;
  onDone: () => void;
}) {
  const [reason, setReason] = useState("");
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
    setBusy(true);
    setError("");

    // upload the photos first, into this deal's private folder
    const paths: string[] = [];
    if (files.length) {
      const storage = createClient().storage.from("report-photos");
      for (const { file } of files) {
        const ext = (file.name.split(".").pop() || "jpg").toLowerCase().replace(/[^a-z0-9]/g, "") || "jpg";
        const path = `${dealId}/${crypto.randomUUID()}.${ext}`;
        const { error } = await storage.upload(path, file, { contentType: file.type });
        if (error) {
          setBusy(false);
          return setError("A photo didn't upload. Check your connection and try again.");
        }
        paths.push(path);
      }
    }

    const { error } = await sheet.run(reason, note.trim(), paths);
    setBusy(false);
    if (error) return setError(error.message);
    onDone();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" role="dialog" aria-modal="true" aria-label={sheet.title}>
      <div
        className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto bg-card p-4 text-card-text"
        style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))" }}
      >
        <h2 className="text-[15px] font-semibold text-card-heading">{sheet.title}</h2>
        <p className="mt-1 text-[12.5px] text-card-muted">{sheet.intro}</p>

        <fieldset className="mt-3 space-y-1.5">
          <legend className="pb-1 text-[10.5px] font-medium uppercase text-card-muted">Reason</legend>
          {sheet.choices.map((c) => (
            <label
              key={c.id}
              className={`flex cursor-pointer items-center gap-2.5 border px-3 py-2 text-[13px] ${reason === c.id ? "border-card-accent" : "border-card-muted/25"}`}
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

        {/* exactly what this choice means */}
        {picked?.outcome && <p className="mt-2 bg-surface px-3 py-2 text-[12px] font-medium text-surface-text">{picked.outcome}</p>}

        {sheet.note && (
          <textarea
            rows={2}
            maxLength={sheet.note.max}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder={sheet.note.placeholder}
            className="mt-2 w-full border border-card-muted/30 bg-transparent px-3 py-2 text-[16px] outline-none placeholder:text-card-muted focus:border-card-accent md:text-[13px]"
          />
        )}

        {sheet.photos && (
          <div className="mt-2">
            <p className="text-[10.5px] font-medium uppercase text-card-muted">
              Photos ({files.length}/{MAX_PHOTOS})
            </p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {files.map((f, i) => (
                <div key={f.url} className="relative size-14 overflow-hidden bg-card-muted/15">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={f.url} alt="" className="size-full object-cover" />
                  <button
                    type="button"
                    aria-label="Remove photo"
                    onClick={() => {
                      URL.revokeObjectURL(f.url);
                      setFiles(files.filter((_, j) => j !== i));
                    }}
                    className="absolute right-0 top-0 grid size-5 place-items-center bg-black/70 text-[12px] text-white"
                  >
                    ×
                  </button>
                </div>
              ))}
              {files.length < MAX_PHOTOS && (
                <label className="grid size-14 cursor-pointer place-items-center border border-dashed border-card-muted/40 text-[20px] text-card-muted">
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
            <p className="pt-1 text-[11px] text-card-muted">Show the problem clearly: tags, stitching, damage, the box.</p>
          </div>
        )}

        {error && <p className="mt-2 text-[12px] text-card-down">{error}</p>}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="h-10 border border-card-accent text-[13px] font-semibold text-card-heading">
            Go back
          </button>
          <button
            type="button"
            disabled={busy}
            onClick={confirm}
            className="h-10 bg-card-accent text-[13px] font-semibold text-card-accent-text disabled:opacity-60"
          >
            {busy ? "One moment…" : sheet.confirm}
          </button>
        </div>
      </div>
    </div>
  );
}
