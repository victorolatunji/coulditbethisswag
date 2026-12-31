"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { refreshBadges } from "@/lib/badges";
import type { DealChat } from "@/lib/chats";
import { newId } from "@/lib/new-id";
import { PHOTO_MAX_MB, PIECE_SIZE, shrinkPhoto } from "@/lib/photos";
import { BOUGHT, FILE_MAX_MB, hashOf, markIn, MAX_FILES, offQuote, PAID_CURRENCIES, type Bought, type ReceiptFile } from "@/lib/receipts";
import { createClient } from "@/lib/supabase/client";
import { LiveCamera } from "./LiveCamera";

const field =
  "mt-1 h-8 w-full border border-card-muted/30 bg-card px-2 text-[12px] text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]";
const label = "block text-[10px] font-medium uppercase text-card-muted";
const tile =
  "grid size-12 flex-none cursor-pointer place-items-center border border-dashed border-card-accent p-1 text-center text-[9px] font-semibold leading-tight text-card-heading disabled:opacity-60";

// The shopper's step at Sourcing: send the receipt, which marks the deal as
// Checked. Later on, only if our team asked for another one.
export function SendReceipt({ chat }: { chat: DealChat }) {
  const status = chat.receipt?.status;
  const again = status === "again" || status === "strike"; // not accepted, but the deal carries on
  const asked = useSearchParams().get("receipt") === "1" && again; // from our team's alert
  const [open, setOpen] = useState(asked);
  return (
    <div className="border-t border-card-muted/15 p-2">
      {again && (
        <p className="px-1 pb-2 text-[11px]">
          <b className="block font-semibold text-card-down">{status === "strike" ? "Our team didn't accept your receipt" : "Our team needs another receipt"}</b>
          {chat.receipt?.note}
        </p>
      )}
      <button type="button" onClick={() => setOpen(true)} className="h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text">
        {again ? "Send another receipt" : "Mark as Checked"}
      </button>
      {open && <ReceiptSheet chat={chat} again={again} onClose={() => setOpen(false)} />}
    </div>
  );
}

// The client asked to cancel, but the shopper has just bought it: one tap to
// the receipt, and none from the alert (it opens the chat with ?receipt=1).
export function AlreadyBought({ chat }: { chat: DealChat }) {
  const fromAlert = useSearchParams().has("receipt");
  const [open, setOpen] = useState(fromAlert);
  return (
    <>
      <button type="button" onClick={() => setOpen(true)} className="mt-1 h-7 text-[11px] font-semibold text-card-heading underline underline-offset-2">
        Already bought it? Send your receipt now.
      </button>
      {open && <ReceiptSheet chat={chat} again={false} proof onClose={() => setOpen(false)} />}
    </>
  );
}

function ReceiptSheet({ chat, again, proof = false, onClose }: { chat: DealChat; again: boolean; proof?: boolean; onClose: () => void }) {
  const router = useRouter();
  const [bought, setBought] = useState<Bought | null>(null);
  const ours = chat.buying?.paid ?? null; // we paid the store, so we know the price
  const [paid, setPaid] = useState(ours ? String(ours) : "");
  const [currency, setCurrency] = useState(ours ? "CAD" : chat.quoteCurrency);
  const [files, setFiles] = useState<ReceiptFile[]>([]);
  const [camera, setCamera] = useState<ReceiptFile["kind"] | null>(null);
  const [asked, setAsked] = useState(false); // the price is off the quote: check it, or say why
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sent = useRef(new Map<string, string>()); // already uploaded, if sending has to be repeated
  const links = useRef<string[]>([]);
  useEffect(() => {
    const l = links.current;
    return () => l.forEach((u) => URL.revokeObjectURL(u));
  }, []);

  // only what belongs to the choice above is shown and sent
  const store = bought === "store";
  const shown = files.filter((f) => !store || f.kind === "receipt");

  async function add(kind: ReceiptFile["kind"], original: Blob, live: boolean) {
    setCamera(null);
    setError("");
    const pdf = original.type === "application/pdf";
    if (!pdf && !original.type.startsWith("image/")) return setError("Add a photo, a screenshot or a PDF.");
    if (original.size > PHOTO_MAX_MB * 1048576) return setError(`That file is too big (${PHOTO_MAX_MB} MB at most).`);
    setBusy(true);
    try {
      // look at the original first: making it smaller drops what's inside it
      const [hash, mark] = await Promise.all([hashOf(original), live ? null : markIn(original)]);
      const small = live || pdf ? original : await shrinkPhoto(original as File, PIECE_SIZE).catch(() => original);
      if (small.size > FILE_MAX_MB * 1048576) return setError(`That file is too big (${FILE_MAX_MB} MB at most).`);
      const url = pdf ? null : URL.createObjectURL(small);
      if (url) links.current.push(url);
      setFiles((now) => [...now, { id: newId(), kind, live, blob: small, type: small.type || original.type, hash, mark, url }]);
    } catch {
      setError("Couldn't open that file. Try another one.");
    } finally {
      setBusy(false);
    }
  }

  const quoted = chat.quotedItem;
  const off = ours === null && quoted !== null && Number(paid) > 0 && offQuote(Number(paid), currency, quoted, chat.quoteCurrency);

  async function send() {
    const price = Number(paid);
    if (!bought) return setError("Pick where you bought it.");
    if (!shown.some((f) => f.kind === "receipt"))
      return setError(store ? "Take a photo of the receipt." : bought === "online" ? "Add the order confirmation." : "Add your payment to the seller.");
    if (!store && !shown.some((f) => f.kind === "piece")) return setError("Take a photo of the piece.");
    if (!paid.trim() || !(price > 0)) return setError("Add the item price.");
    if (shown.length > MAX_FILES) return setError(`${MAX_FILES} files at most.`);
    if (off && !asked) {
      setAsked(true);
      return setError("");
    }
    if (off && reason.trim().length < 3) return setError("If the price is right, say why it's different.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    for (const f of shown) {
      if (sent.current.has(f.id)) continue;
      const ext = f.type === "application/pdf" ? "pdf" : f.type === "image/jpeg" ? "jpg" : (f.type.split("/")[1] ?? "jpg");
      const path = `${chat.id}/${f.id}.${ext}`;
      const { error } = await supabase.storage.from("receipts").upload(path, f.blob, { contentType: f.type });
      if (error) {
        setBusy(false);
        return setError("A photo didn't upload. Check your connection and try again.");
      }
      sent.current.set(f.id, path);
    }
    const { error } = await supabase.rpc("send_receipt", {
      p_deal: chat.id,
      p_bought: bought,
      p_paid: price,
      p_currency: currency,
      p_files: shown.map((f) => ({ path: sent.current.get(f.id), kind: f.kind, live: f.live, hash: f.hash, mark: f.mark })),
      p_reason: off ? reason.trim() : null,
    });
    setBusy(false);
    if (error) return setError(error.message);
    onClose();
    refreshBadges();
    router.refresh();
  }

  const title = again ? "Send another receipt" : proof ? "Send your receipt" : "Mark as Checked?";
  const full = shown.length >= MAX_FILES;
  const thumbs = (kind: ReceiptFile["kind"]) =>
    shown
      .filter((f) => f.kind === kind)
      .map((f) => (
        <span key={f.id} className="relative size-12 flex-none border border-card-muted/30">
          {f.url ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={f.url} alt="" className="size-full object-cover" />
          ) : (
            <span className="grid size-full place-items-center text-[11px] font-bold text-card-heading">PDF</span>
          )}
          <button
            type="button"
            disabled={busy}
            onClick={() => setFiles((now) => now.filter((x) => x.id !== f.id))}
            aria-label="Remove"
            className="absolute right-0 top-0 grid size-5 place-items-center bg-card-accent text-[11px] leading-none text-card-accent-text"
          >
            ×
          </button>
        </span>
      ));
  const take = (kind: ReceiptFile["kind"]) =>
    !full && (
      <button type="button" disabled={busy} onClick={() => setCamera(kind)} className={tile}>
        Take photo
      </button>
    );

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <form
        noValidate
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) send();
        }}
        className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto bg-card p-3.5 text-card-text"
        style={{ paddingBottom: "calc(14px + env(safe-area-inset-bottom, 0px))" }}
      >
        <h2 className="text-[12px] font-semibold text-card-heading">{title}</h2>
        <div className="mt-1.5 bg-card-accent px-2.5 py-2 text-[11px] text-card-accent-text">
          <b className="block">For our team only</b>
          Your client never sees these photos or screenshots.
        </div>
        <p className="mt-1.5 text-[11px] text-card-muted">Cover any card numbers.</p>

        <div className="mt-3 grid grid-cols-3 border border-card-accent" role="group" aria-label="Where you bought it">
          {BOUGHT.map((b) => (
            <button
              key={b.id}
              type="button"
              aria-pressed={bought === b.id}
              onClick={() => {
                setBought(b.id);
                setError("");
              }}
              className={`h-8 text-[11px] font-semibold ${bought === b.id ? "bg-card-accent text-card-accent-text" : "text-card-heading"}`}
            >
              {b.label}
            </button>
          ))}
        </div>

        {bought && (
          <>
            <p className={`${label} mt-3`}>{store ? "Receipt" : bought === "online" ? "Order confirmation" : "Your payment to the seller"}</p>
            <div className="mt-1 flex flex-wrap gap-1.5">
              {thumbs("receipt")}
              {store
                ? take("receipt")
                : !full && (
                    <label className={`${tile} focus-within:outline focus-within:outline-2 ${busy ? "opacity-60" : ""}`}>
                      Image or PDF
                      <input
                        type="file"
                        accept="image/*,application/pdf"
                        disabled={busy}
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          e.target.value = "";
                          if (f) add("receipt", f, false);
                        }}
                      />
                    </label>
                  )}
            </div>
            {!store && (
              <>
                <p className={`${label} mt-2.5`}>The piece, with you now</p>
                <div className="mt-1 flex flex-wrap gap-1.5">
                  {thumbs("piece")}
                  {take("piece")}
                </div>
              </>
            )}
            {ours === null && (
              <div className="mt-2.5 grid grid-cols-[1fr_88px] gap-2">
                <label className={label}>
                  Item price you paid
                  <input
                    type="number"
                    inputMode="decimal"
                    min={0}
                    step="0.01"
                    placeholder="0.00"
                    value={paid}
                    onChange={(e) => setPaid(e.target.value)}
                    className={field}
                  />
                </label>
                <label className={label}>
                  Currency
                  <select value={currency} onChange={(e) => setCurrency(e.target.value)} className={field}>
                    {PAID_CURRENCIES.map((c) => (
                      <option key={c}>{c}</option>
                    ))}
                  </select>
                </label>
              </div>
            )}
            {asked && off && (
              <div className="mt-2.5 border-l-2 border-card-down pl-2.5">
                <p className="text-[11px] font-semibold">
                  You quoted {chat.quoteCurrency} {quoted!.toFixed(2)}. Check the price you typed.
                </p>
                <p className="text-[11px] text-card-muted">Our team checks the difference before you can ship.</p>
                <label className={`${label} mt-1.5`}>
                  If it&apos;s right, say why
                  <input value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} className={field} />
                </label>
              </div>
            )}
          </>
        )}

        {error && (
          <p role="alert" className="mt-2 text-[11px] text-card-down">
            {error}
          </p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={onClose}
            disabled={busy}
            className="h-8 border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60"
          >
            Go back
          </button>
          <button type="submit" disabled={busy} className="h-8 bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
            {busy ? "One moment…" : again || proof ? "Send" : "Mark as Checked"}
          </button>
        </div>
      </form>
      {camera && (
        <LiveCamera
          title={camera === "receipt" ? "Photo of the receipt" : "Photo of the piece"}
          onPhoto={(b) => add(camera, b, true)}
          onFile={(f) => add(camera, f, false)}
          onClose={() => setCamera(null)}
        />
      )}
    </div>
  );
}
