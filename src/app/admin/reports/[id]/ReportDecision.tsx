"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { AdminCase } from "@/lib/admin";
import { refreshBadges } from "@/lib/badges";
import { COURIERS } from "@/lib/couriers";
import { newId } from "@/lib/new-id";
import { cad } from "@/lib/pay-words";
import { PIECE_SIZE, shrinkPhoto } from "@/lib/photos";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";
import { badProof } from "@/lib/upload-receipt";

type Pick = "refunded" | "part_refunded" | "rejected";
const solid = "h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60";
const outline = "h-8 w-full border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60";
const box = "mt-1 h-8 w-full border border-card-muted/30 bg-card px-2 text-[12px] normal-case text-card-text outline-none focus:border-card-accent md:text-[11px]";
const label = "mt-2 block text-[10px] font-medium uppercase text-card-muted";
const link = "text-[10px] font-semibold text-card-muted underline underline-offset-2";

// the shopper already has the item price: their fee goes first, we cover the rest
const feeFirst = (part: number, fee: number) =>
  !(part > 0)
    ? `Up to ${cad(fee)} comes off the shopper's fee. We cover the rest.`
    : part > fee
      ? `${cad(fee)} comes off the shopper's fee. We cover ${cad(part - fee)}.`
      : `${cad(part)} comes off the shopper's fee.`;

// Decide a case. Who covers a refund follows our rule (case_cover in the
// database); a piece can have to come back first. Both sides read the
// decision in their own chat. `first`: reopened, what we decided before.
export function ReportDecision({ id, currency, kind, c, before, first }: { id: string; currency: string; kind: string; c: AdminCase; before: string | null; first: string | null }) {
  const router = useRouter();
  const [pick, setPick] = useState<Pick | null>(null);
  const [back, setBack] = useState(false); // "It's back" was tapped
  const [fraud, setFraud] = useState(false);
  const [amount, setAmount] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [asking, setAsking] = useState(false); // the return label form
  const [early, setEarly] = useState(false); // deciding without waiting for the return
  const waiting = c.back?.state === "waiting";
  const who = c.back?.to === "shopper" ? "the shopper" : "us";

  async function decide() {
    if (!pick) return setError("Pick one.");
    const n = Number(amount);
    if (pick === "part_refunded" && !(n > 0)) return setError("Enter the amount.");
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("resolve_report", {
      p_report: id,
      p_outcome: pick,
      p_amount: pick === "part_refunded" ? n : null,
      p_note: note,
      p_fraud: pick === "refunded" && fraud,
      p_back: back,
    });
    if (error) {
      setBusy(false);
      return setError(error.message);
    }
    await tidyMoney();
    setBusy(false);
    refreshBadges();
    router.refresh();
  }

  const covers =
    pick === "refunded" && fraud
      ? c.cover.owes > 0
        ? `The shopper owes us ${cad(c.cover.owes)} and is suspended until it's settled.`
        : "Nothing was paid to the shopper yet. They're suspended."
      : c.cover.shopper
        ? pick === "part_refunded"
          ? `${Number(amount) > 0 ? cad(Number(amount)) : "It"} comes off the shopper's pay.`
          : "It comes from the money on hold. The shopper isn't paid."
        : pick === "part_refunded" && c.cover.fee > 0
          ? feeFirst(Number(amount), c.cover.fee)
        : c.cover.has > 0
          ? `We cover it. The shopper already has ${cad(c.cover.has)}.`
          : c.cover.company
            ? "We cover it, because we paid the store."
            : "We cover it. The shopper gets back what they spent.";

  if (asking) return <AskReturn id={id} c={c} onClose={() => setAsking(false)} />;

  const choosing = !waiting || early || back;
  return (
    <section className="mt-2 bg-card p-3.5 text-card-text">
      {waiting && (
        <div className={choosing ? "pb-3" : ""}>
          <h2 className="text-[12px] font-semibold text-card-heading">Waiting for the return</h2>
          <p className="pt-0.5 text-[11px] text-card-muted [overflow-wrap:anywhere]">
            It goes to {who}
            {(c.back?.courier || c.back?.tracking) && ` · ${[c.back.courier, c.back.tracking].filter(Boolean).join(" ")}`}
          </p>
          {!choosing && (
            <button
              type="button"
              onClick={() => {
                setBack(true);
                setPick("refunded");
              }}
              className={`${solid} mt-2`}
            >
              It&apos;s back
            </button>
          )}
          <p className="flex flex-wrap gap-x-4 pt-2">
            {c.back?.label && (
              <a href={c.back.label} target="_blank" rel="noopener noreferrer" className={link}>
                See the label
              </a>
            )}
            <button type="button" onClick={() => setAsking(true)} className={link}>
              Send a new label
            </button>
            {!choosing && (
              <button type="button" onClick={() => setEarly(true)} className={link}>
                Decide without it
              </button>
            )}
          </p>
        </div>
      )}
      {choosing && (
        <>
          <div className="flex items-baseline justify-between gap-3">
            <h2 className="text-[12px] font-semibold text-card-heading">Decide</h2>
            {first && <p className="text-[11px] text-card-muted">First decision: {first}</p>}
          </div>
          <div className="mt-2 grid grid-cols-3 divide-x divide-card-accent border border-card-accent">
            {(
              [
                ["refunded", "Full refund"],
                ["part_refunded", "Part refund"],
                ["rejected", before ? "No change" : "No refund"],
              ] as [Pick, string][]
            ).map(([key, text]) => (
              <button key={key} type="button" aria-pressed={pick === key} onClick={() => setPick(key)} className={`h-8 text-[11px] font-semibold ${pick === key ? "bg-card-accent text-card-accent-text" : "text-card-heading"}`}>
                {text}
              </button>
            ))}
          </div>
          {pick === "part_refunded" && (
            <label className={label}>
              {before === "part_refunded" ? "New total" : "Amount"} ({currency})
              <input type="number" inputMode="decimal" min={0} step="0.01" value={amount} onChange={(e) => setAmount(e.target.value)} className={box} />
            </label>
          )}
          {pick && pick !== "rejected" && <p className="mt-2 border-l-2 border-card-accent pl-2.5 text-[11px]">{covers}</p>}
          {pick === "refunded" && kind !== "not_as_described" && kind !== "changed_mind" && (
            <label className="mt-2 flex items-center gap-2 text-[11px]">
              <input type="checkbox" checked={fraud} onChange={(e) => setFraud(e.target.checked)} className="accent-[var(--card-accent)]" />
              Fraud: {kind === "lost" ? "never shipped" : kind === "fake" ? "fake on purpose" : "on purpose"}
            </label>
          )}
          {pick && (
            <>
              <label className={label}>
                Note for our team (optional)
                <input value={note} onChange={(e) => setNote(e.target.value)} maxLength={1000} className={box} />
              </label>
              {error && (
                <p role="alert" className="pt-2 text-[11px] text-card-down">
                  {error}
                </p>
              )}
              <button type="button" onClick={decide} disabled={busy} className={`${solid} mt-2.5`}>
                {busy ? "One moment…" : "Confirm"}
              </button>
            </>
          )}
          {!waiting && kind !== "lost" && kind !== "changed_mind" && !pick && (
            <button type="button" onClick={() => setAsking(true)} className={`${outline} mt-2`}>
              Ask for the piece back first
            </button>
          )}
        </>
      )}
    </section>
  );
}

// Our prepaid label, for the client to send the piece back
function AskReturn({ id, c, onClose }: { id: string; c: AdminCase; onClose: () => void }) {
  const router = useRouter();
  const [courier, setCourier] = useState("");
  const [tracking, setTracking] = useState("");
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function go() {
    if (!file) return setError("Add the label.");
    const bad = badProof(file, "The label");
    if (bad) return setError(bad);
    setBusy(true);
    setError("");
    const problem = await save(file).catch(() => "It didn't upload. Try again.");
    setBusy(false);
    if (problem) return setError(problem);
    onClose();
    router.refresh();
  }
  async function save(f: File) {
    const pdf = f.type === "application/pdf";
    const small = pdf ? null : await shrinkPhoto(f, PIECE_SIZE).catch(() => null);
    if (!pdf && !small) return "That photo can't be opened here. Try a PDF or a JPG.";
    const path = `${id}/${newId()}.${pdf ? "pdf" : "jpg"}`;
    const supabase = createClient();
    const up = await supabase.storage.from("case-labels").upload(path, small ?? f, { contentType: pdf ? "application/pdf" : "image/jpeg" });
    if (up.error) return "It didn't upload. Check your connection and try again.";
    const { error } = await supabase.rpc("ask_return", { p_report: id, p_label: path, p_courier: courier, p_tracking: tracking });
    return error?.message ?? null;
  }

  return (
    <section className="mt-2 bg-card p-3.5 text-card-text">
      <h2 className="text-[12px] font-semibold text-card-heading">Return label for the client</h2>
      <p className="pt-0.5 text-[11px] text-card-muted">
        Make it out to {c.cover.shopper ? "the shopper, because the refund comes from their money" : "us, because we cover the refund"}. The refund waits until it&apos;s back.
      </p>
      <label className="mt-2 flex h-8 cursor-pointer items-center justify-center border border-dashed border-card-accent px-2 text-[11px] font-semibold text-card-heading focus-within:outline focus-within:outline-2">
        <span className="truncate">{file ? `✓ ${file.name}` : "Add the label (PDF or photo)"}</span>
        <input
          type="file"
          accept="application/pdf,image/*"
          className="sr-only"
          disabled={busy}
          onChange={(e) => {
            setFile(e.target.files?.[0] ?? file);
            e.target.value = "";
            setError("");
          }}
        />
      </label>
      <div className="grid grid-cols-2 gap-2">
        <label className={label}>
          Courier (optional)
          <select value={courier} onChange={(e) => setCourier(e.target.value)} className={box}>
            <option value="">–</option>
            {COURIERS.map((x) => (
              <option key={x}>{x}</option>
            ))}
          </select>
        </label>
        <label className={label}>
          Tracking (optional)
          <input value={tracking} onChange={(e) => setTracking(e.target.value)} maxLength={60} autoComplete="off" spellCheck={false} className={box} />
        </label>
      </div>
      {error && (
        <p role="alert" className="pt-2 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <div className="mt-2.5 grid grid-cols-2 gap-2">
        <button type="button" disabled={busy} onClick={onClose} className={outline}>
          Go back
        </button>
        <button type="button" disabled={busy} onClick={go} className={solid}>
          {busy ? "One moment…" : "Send to the client"}
        </button>
      </div>
    </section>
  );
}
