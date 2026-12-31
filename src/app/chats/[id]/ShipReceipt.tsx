"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import { refreshBadges } from "@/lib/badges";
import type { DealChat } from "@/lib/chats";
import { PAID_CURRENCIES } from "@/lib/receipts";
import { createClient } from "@/lib/supabase/client";
import { badProof, uploadProof } from "@/lib/upload-receipt";

const field =
  "mt-1 h-8 w-full border border-card-muted/30 bg-card px-2 text-[12px] text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]";
const label = "block text-[10px] font-medium uppercase text-card-muted";

// What shipping cost and its receipt, so our team can pay it back. Part of
// "Mark as Shipped", and on its own when it's still missing.
export function useShipProof(chat: DealChat) {
  const [paid, setPaid] = useState("");
  const [currency, setCurrency] = useState(chat.quoteCurrency);
  const [file, setFile] = useState<File | null>(null);
  const sent = useRef<{ file: File; path: string } | null>(null); // already uploaded, if sending has to be repeated

  function missing() {
    if (!(Number(paid) > 0)) return "Add what shipping cost you.";
    if (!file) return "Add the shipping receipt.";
    return badProof(file, "The shipping receipt");
  }

  // what went wrong, or null. Never leaves them waiting: a minute at most.
  function send() {
    const late = new Promise((done) => setTimeout(done, 60_000)).then(() => "This is taking too long. Check your connection and try again.");
    return Promise.race([upload(), late]).catch(() => "Something went wrong. Try again.");
  }

  async function upload() {
    if (sent.current?.file !== file) {
      const up = await uploadProof(chat.id, file!);
      if ("error" in up) return up.error;
      sent.current = { file: file!, path: up.path };
    }
    const { error } = await createClient().rpc("send_ship_receipt", { p_deal: chat.id, p_paid: Number(paid), p_currency: currency, p_path: sent.current!.path });
    return error?.message ?? null;
  }

  return { paid, setPaid, currency, setCurrency, file, setFile, missing, send };
}

export function ShipProof({ proof, disabled }: { proof: ReturnType<typeof useShipProof>; disabled: boolean }) {
  return (
    <fieldset disabled={disabled} className="mt-3 border-t border-card-muted/15 pt-2.5">
      <p className="text-[11px] text-card-muted">
        <b className="block font-semibold text-card-heading">For our team only</b>
        You get the item price back once we approve this, and shipping with your fee, up to your quote. The photo must show the shipping cost, tracking number and shipping company.
      </p>
      <div className="mt-2 grid grid-cols-[1fr_88px] gap-2">
        <label className={label}>
          Shipping cost
          <input type="number" inputMode="decimal" min={0} step="0.01" placeholder="0.00" value={proof.paid} onChange={(e) => proof.setPaid(e.target.value)} className={field} />
        </label>
        <label className={label}>
          Currency
          <select value={proof.currency} onChange={(e) => proof.setCurrency(e.target.value)} className={field}>
            {PAID_CURRENCIES.map((c) => (
              <option key={c}>{c}</option>
            ))}
          </select>
        </label>
      </div>
      <label className="mt-2 flex h-8 cursor-pointer items-center justify-center border border-dashed border-card-accent px-2 text-[11px] font-semibold text-card-heading focus-within:outline focus-within:outline-2">
        <span className="truncate">{proof.file ? `✓ ${proof.file.name}` : "Add shipping receipt (photo or PDF)"}</span>
        <input
          type="file"
          accept="image/*,application/pdf"
          className="sr-only"
          onChange={(e) => {
            const f = e.target.files?.[0];
            e.target.value = "";
            if (f) proof.setFile(f);
          }}
        />
      </label>
    </fieldset>
  );
}

// After it shipped: the receipt is still missing, or our team asked for another one
export function SendShipReceipt({ chat }: { chat: DealChat }) {
  const router = useRouter();
  const proof = useShipProof(chat);
  const [open, setOpen] = useState(useSearchParams().get("receipt") === "ship"); // from our team's alert
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    const missing = proof.missing();
    if (missing) return setError(missing);
    setBusy(true);
    setError("");
    const problem = await proof.send();
    setBusy(false);
    if (problem) return setError(problem);
    setOpen(false);
    refreshBadges();
    router.refresh();
  }

  return (
    <div className="border-t border-card-muted/15 p-2">
      <p className="px-1 pb-2 text-[11px]">
        {chat.shipReceipt!.status === "again" ? (
          <>
            <b className="block font-semibold text-card-down">Our team needs another shipping receipt</b>
            {chat.shipReceipt!.note}
          </>
        ) : (
          "We need your shipping receipt to pay you."
        )}
      </p>
      <button type="button" onClick={() => setOpen(true)} className="h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text">
        Send shipping receipt
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" role="dialog" aria-modal="true" aria-label="Send shipping receipt">
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) save();
            }}
            className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto bg-card p-3.5 text-card-text"
            style={{ paddingBottom: "calc(14px + env(safe-area-inset-bottom, 0px))" }}
          >
            <h2 className="text-[12px] font-semibold text-card-heading">Send shipping receipt</h2>
            <ShipProof proof={proof} disabled={busy} />
            {error && (
              <p role="alert" className="mt-2 text-[11px] text-card-down">
                {error}
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setOpen(false)} className="h-8 border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60">
                Go back
              </button>
              <button type="submit" disabled={busy} className="h-8 bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
                {busy ? "One moment…" : "Send"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}
