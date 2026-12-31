"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import type { DealChat } from "@/lib/chats";
import { COURIERS } from "@/lib/couriers";
import { createClient } from "@/lib/supabase/client";
import { SendParcel } from "./SendParcel";
import { ShipProof, useShipProof } from "./ShipReceipt";

const OTHER = "Other";
const field =
  "mt-1 h-8 w-full border border-card-muted/30 bg-card px-2 text-[12px] text-card-text outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]";

// The shopper's step at Checked: mark it as shipped with the courier and
// tracking number (the client gets both by email). While it's on its way,
// the same box adds or corrects them.
export function ShipDeal({ chat }: { chat: DealChat }) {
  const [open, setOpen] = useState(false);
  const shipped = chat.stage >= 3;
  if (chat.buying?.needsParcel || chat.buying?.needsLabel) return <SendParcel chat={chat} />;
  const label = shipped ? null : chat.buying?.label;
  const again = !shipped && chat.shipReceipt?.status === "again";
  // sent: our team looks at the receipt first, then it's Shipped by itself
  if (!shipped && chat.tooLate && !again) {
    const sent = chat.shipReceipt?.sent;
    return (
      <p className="border-t border-card-muted/15 px-3 py-2 text-[11px]">
        <span className="block text-[10px] uppercase text-card-muted">{sent?.courier || "Tracking"} · to be checked</span>
        <span className="block select-all break-all font-semibold leading-tight">{sent?.number}</span>
      </p>
    );
  }
  return (
    <div className="space-y-2 border-t border-card-muted/15 p-2">
      {again && (
        <p className="px-1 text-[11px]">
          <b className="block font-semibold text-card-down">Our team needs another shipping receipt</b>
          {chat.shipReceipt!.note}
        </p>
      )}
      {label && (
        <dl className="space-y-0.5 text-[11px]">
          <div className="flex justify-between gap-3">
            <dt className="text-card-muted">Courier</dt>
            <dd className="font-semibold">{label.courier}</dd>
          </div>
          <div className="flex justify-between gap-3">
            <dt className="flex-none text-card-muted">Tracking number</dt>
            {/* one tap selects all of it, ready to copy */}
            <dd className="min-w-0 select-all font-semibold [overflow-wrap:anywhere]">{label.number}</dd>
          </div>
        </dl>
      )}
      {label?.url && (
        <a
          href={label.url}
          target="_blank"
          rel="noopener noreferrer"
          className="flex h-8 w-full items-center justify-center border border-card-accent text-[11px] font-semibold text-card-heading"
        >
          Open the shipping label
        </a>
      )}
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`h-8 w-full text-[11px] font-semibold ${shipped ? "border border-card-accent text-card-heading" : "bg-card-accent text-card-accent-text"}`}
      >
        {again ? "Send shipping receipt" : !shipped ? "Mark as Shipped" : chat.tracking ? "Change tracking" : "Add tracking"}
      </button>
      {open && <ShipSheet chat={chat} shipped={shipped} onClose={() => setOpen(false)} />}
    </div>
  );
}

function ShipSheet({ chat, shipped, onClose }: { chat: DealChat; shipped: boolean; onClose: () => void }) {
  const router = useRouter();
  const label = shipped ? null : (chat.buying?.label ?? null); // ours, already filled in
  const now = chat.tracking ?? label ?? chat.shipReceipt?.sent ?? null;
  const listed = !now || COURIERS.includes(now.courier);
  const [courier, setCourier] = useState(now ? (listed ? now.courier : OTHER) : "");
  const [other, setOther] = useState(listed ? "" : now!.courier);
  const [number, setNumber] = useState(now?.number ?? "");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  // the shopper pays for shipping: what it cost comes along, for our team
  const asks = !shipped && (chat.shipReceipt?.status === "none" || chat.shipReceipt?.status === "again");
  const waits = !shipped && !!chat.shipReceipt && chat.shipReceipt.status !== "approved"; // our team looks first
  const proof = useShipProof(chat);

  async function save() {
    const name = courier === OTHER ? other.trim() : courier;
    if (!name) return setError("Pick the courier.");
    if (!number.trim()) return setError("Add the tracking number.");
    const missing = asks && proof.missing();
    if (missing) return setError(missing);
    setBusy(true);
    setError("");
    const problem = asks && (await proof.send());
    if (problem) {
      setBusy(false);
      return setError(problem);
    }
    const { error } = await createClient().rpc("ship_deal", { p_deal: chat.id, p_courier: name, p_tracking: number });
    setBusy(false);
    if (error) return setError(error.message);
    onClose();
    refreshBadges();
    router.refresh();
  }

  const title = shipped ? "Tracking details" : waits && chat.shipReceipt?.status === "again" ? "Send shipping receipt" : "Mark as Shipped?";
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" role="dialog" aria-modal="true" aria-label={title}>
      <form
        onSubmit={(e) => {
          e.preventDefault();
          if (!busy) save();
        }}
        className="max-h-[90dvh] w-full max-w-[440px] overflow-y-auto bg-card p-3.5 text-card-text"
        style={{ paddingBottom: "calc(14px + env(safe-area-inset-bottom, 0px))" }}
      >
        <h2 className="text-[12px] font-semibold text-card-heading">{title}</h2>
        <p className="mt-0.5 text-[11px] text-card-muted">
          {waits ? `Our team checks the receipt first. Then ${chat.other.name} gets the tracking by email. Nobody can cancel once you send this.` : `${chat.other.name} gets the courier and number by email.${shipped ? "" : " Nobody can cancel once it has shipped."}`}
        </p>

        {label ? (
          <p className="mt-3 text-[11px]">
            <span className="block text-[10px] font-medium uppercase text-card-muted">{label.courier}</span>
            <b className="block break-all font-semibold">{label.number}</b>
          </p>
        ) : (
          <>
            <label className="mt-3 block text-[10px] font-medium uppercase text-card-muted">
              Courier
              <select value={courier} onChange={(e) => setCourier(e.target.value)} className={field}>
                <option value="" disabled>
                  Pick one
                </option>
                {[...COURIERS, OTHER].map((c) => (
                  <option key={c}>{c}</option>
                ))}
              </select>
            </label>
            {courier === OTHER && (
              <label className="mt-2 block text-[10px] font-medium uppercase text-card-muted">
                Courier&apos;s name
                <input value={other} onChange={(e) => setOther(e.target.value)} maxLength={30} className={field} />
              </label>
            )}
            <label className="mt-2 block text-[10px] font-medium uppercase text-card-muted">
              Tracking number
              <input
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                maxLength={50}
                autoCapitalize="characters"
                autoComplete="off"
                autoCorrect="off"
                spellCheck={false}
                className={field}
              />
            </label>
          </>
        )}

        {asks && <ShipProof proof={proof} disabled={busy} />}

        {error && (
          <p role="alert" className="mt-2 text-[11px] text-card-down">
            {error}
          </p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={onClose} className="h-8 border border-card-accent text-[11px] font-semibold text-card-heading">
            Go back
          </button>
          <button type="submit" disabled={busy} className="h-8 bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60">
            {busy ? "One moment…" : shipped ? "Save" : waits ? "Send" : "Mark as Shipped"}
          </button>
        </div>
      </form>
    </div>
  );
}
