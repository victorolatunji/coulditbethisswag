"use client";

import { useRouter } from "next/navigation";
import { useRef, useState } from "react";
import { refreshBadges } from "@/lib/badges";
import type { DealChat } from "@/lib/chats";
import { cad, priceChange } from "@/lib/pay-words";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";
import { badProof, uploadProof } from "@/lib/upload-receipt";

const field =
  "mt-1 w-full border border-card-muted/30 bg-card px-2 text-[12px] normal-case text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]";
const label = "mt-2 block text-[10px] font-medium uppercase text-card-muted";
const button = "h-8 w-full text-[11px] font-semibold disabled:opacity-60";
const outline = `${button} border border-card-accent text-card-heading`;
const solid = `${button} bg-card-accent text-card-accent-text`;

// The shop's price went up before it was bought: the shopper asks the client
// for the new one, with proof that both the client and our team see. Once per deal.
export function AskPrice({ chat }: { chat: DealChat }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [price, setPrice] = useState("");
  const [why, setWhy] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const sent = useRef<{ file: File; path: string } | null>(null); // already uploaded, if sending has to be repeated

  async function ask() {
    if (!(Number(price) > (chat.quotedItem ?? 0))) return setError(`You quoted ${cad(chat.quotedItem ?? 0)}. The new price has to be higher.`);
    if (chat.quotedItem && Number(price) > chat.quotedItem * 2) return setError(`A new price can be up to double your quote: ${cad(chat.quotedItem * 2)}. If it costs more, end the deal.`);
    if (why.trim().length < 5) return setError("Say what changed.");
    if (!file) return setError("Add proof of the new price.");
    const bad = badProof(file, "The proof");
    if (bad) return setError(bad);
    setBusy(true);
    setError("");
    if (sent.current?.file !== file) {
      const up = await uploadProof(chat.id, file);
      if ("error" in up) {
        setBusy(false);
        return setError(up.error);
      }
      sent.current = { file, path: up.path };
    }
    const { error } = await createClient().rpc("ask_price", { p_deal: chat.id, p_price: Number(price), p_why: why, p_path: sent.current.path });
    setBusy(false);
    if (error) return setError(error.message);
    setOpen(false);
    router.refresh();
  }

  return (
    <div className="border-t border-card-muted/15 p-2 text-center">
      <button type="button" onClick={() => setOpen(true)} className="h-7 px-3 text-[11px] font-semibold text-card-heading underline underline-offset-2">
        Price went up? Ask for a new price
      </button>
      {open && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 text-left md:items-center" role="dialog" aria-modal="true" aria-label="Ask for a new price">
          <form
            noValidate
            onSubmit={(e) => {
              e.preventDefault();
              if (!busy) ask();
            }}
            className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto bg-card p-3.5 text-card-text"
            style={{ paddingBottom: "calc(14px + env(safe-area-inset-bottom, 0px))" }}
          >
            <h2 className="text-[12px] font-semibold text-card-heading">Ask for a new price</h2>
            <p className="mt-1 text-[11px] text-card-muted">Don&apos;t buy it before the client answers. If they say no, they get a full refund and it doesn&apos;t count against you.</p>
            <label className={label}>
              New item price (CA$)
              <input type="number" inputMode="decimal" min={0} step="0.01" value={price} onChange={(e) => setPrice(e.target.value)} placeholder="0.00" className={`${field} h-8`} />
            </label>
            {chat.quotedItem !== null && <p className="pt-1 text-[10px] text-card-muted">You quoted {cad(chat.quotedItem)}.</p>}
            <label className={label}>
              What changed?
              <textarea rows={2} maxLength={300} value={why} onChange={(e) => setWhy(e.target.value)} placeholder="Your client sees this" className={`${field} py-1.5`} />
            </label>
            <label className="mt-2 flex h-8 cursor-pointer items-center justify-center border border-dashed border-card-accent px-2 text-[11px] font-semibold text-card-heading focus-within:outline focus-within:outline-2">
              <span className="truncate">{file ? `✓ ${file.name}` : "Add proof of the price (photo or PDF)"}</span>
              <input
                type="file"
                accept="image/*,application/pdf"
                className="sr-only"
                disabled={busy}
                onChange={(e) => {
                  const f = e.target.files?.[0];
                  e.target.value = "";
                  if (!f) return;
                  setFile(f);
                  setError("");
                }}
              />
            </label>
            <p className="pt-1 text-[10px] text-card-muted">Your client sees this proof. Show the new price only, never your receipt or personal details.</p>
            {Number(price) > (chat.quotedItem ?? 0) && (
              <p className="mt-2 flex justify-between gap-3 border-l-2 border-card-down pl-2.5 text-[11px] font-semibold">
                <span>Price change, if they accept</span>
                <span>-{cad(priceChange(Number(price) - (chat.quotedItem ?? 0)))}</span>
              </p>
            )}
            {error && (
              <p role="alert" className="mt-2 text-[11px] text-card-down">
                {error}
              </p>
            )}
            <div className="mt-3 grid grid-cols-2 gap-2">
              <button type="button" disabled={busy} onClick={() => setOpen(false)} className={outline}>
                Go back
              </button>
              <button type="submit" disabled={busy} className={solid}>
                {busy ? "One moment…" : "Ask the client"}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}

// While the client hasn't answered: they accept and pay the difference, or
// the deal ends with everything back. The shopper can take it back.
export function NewPrice({ chat }: { chat: DealChat }) {
  const router = useRouter();
  const { old, price, why, extra, proof } = chat.newPrice!;
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const isClient = chat.myRole === "client";

  async function end(question: string, call: "decline_price" | "withdraw_price") {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc(call, { p_deal: chat.id });
    setBusy(false);
    if (error) return setError(error.message);
    if (isClient) tidyMoney();
    refreshBadges();
    router.refresh();
  }

  // to Stripe's pay page, and back to this chat
  async function pay() {
    setBusy(true);
    setError("");
    const answer = await fetch("/api/pay/extra", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ deal: chat.id, total: extra!.total }),
    })
      .then((r) => r.json())
      .catch(() => null);
    if (answer?.url) return window.location.assign(answer.url);
    setBusy(false);
    setError(answer?.error ?? "Couldn't open the pay page. Try again.");
  }

  return (
    <div className="space-y-2 border-t border-card-muted/15 px-3 py-2">
      <p className="text-[11px]">
        <b className="block font-semibold text-card-heading">New item price</b>
        <s className="text-card-muted">{cad(old)}</s> <b>{cad(price)}</b>
        <span className="block pt-0.5 text-card-muted [overflow-wrap:anywhere]">&ldquo;{why}&rdquo;</span>
      </p>
      {proof && (
        <a href={proof.url} target="_blank" rel="noopener noreferrer" className="flex w-fit items-center gap-2.5 text-[11px] font-semibold text-card-heading">
          {proof.pdf ? (
            <span className="grid size-14 place-items-center border border-card-muted/30 font-bold">PDF</span>
          ) : (
            // a private link that expires
            // eslint-disable-next-line @next/next/no-img-element
            <img src={proof.url} alt="" className="size-14 border border-card-muted/30 object-cover" />
          )}
          <span className="underline underline-offset-2">See proof of the new price</span>
        </a>
      )}
      {isClient ? (
        <>
          {extra && (
            <dl className="border-t border-card-muted/15 pt-1.5 text-[11px]">
              <div className="flex justify-between gap-3 font-semibold">
                <dt>You pay the difference</dt>
                <dd>{cad(extra.total)}</dd>
              </div>
            </dl>
          )}
          {!chat.luxury && price >= 1000 && (
            <p className="text-[10px] text-card-muted">From CA$1,000 you have 7 days to check it once it arrives, and our team decides cancels.</p>
          )}
          <button type="button" disabled={busy || !extra} onClick={pay} className={solid}>
            {busy ? "One moment…" : `Accept and pay${extra ? ` ${cad(extra.total)}` : ""}`}
          </button>
          <button type="button" disabled={busy} onClick={() => end("Say no and cancel the deal? You get a full refund. It takes 5 to 10 business days.", "decline_price")} className={outline}>
            No thanks, cancel and refund me
          </button>
        </>
      ) : (
        <button type="button" disabled={busy} onClick={() => end(`Take it back? The deal carries on at ${cad(old)}.`, "withdraw_price")} className={outline}>
          {busy ? "One moment…" : "Take it back"}
        </button>
      )}
      {error && (
        <p role="alert" className="text-[11px] text-card-down">
          {error}
        </p>
      )}
    </div>
  );
}
