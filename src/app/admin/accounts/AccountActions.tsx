"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { createClient } from "@/lib/supabase/client";
import { DEMO_NOTE, useDemo } from "../demo";

const small = "h-8 px-3 text-[12px] font-semibold disabled:opacity-60";

// Vet a shopper (they can quote), or take it away
export function VetButton({ id, vetted }: { id: string; vetted: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const demo = useDemo();
  async function toggle() {
    if (demo) return alert(DEMO_NOTE);
    if (vetted && !confirm("Remove vetted? They can't quote until vetted again.")) return;
    setBusy(true);
    const { error } = await createClient().from("shoppers").update({ vetted: !vetted }).eq("id", id);
    setBusy(false);
    if (error) return alert(error.message);
    router.refresh();
  }
  return (
    <button
      type="button"
      onClick={toggle}
      disabled={busy}
      className={`${small} flex-none ${vetted ? "border border-card-accent text-card-heading" : "bg-card-accent text-card-accent-text"}`}
    >
      {vetted ? "Unvet" : "Vet"}
    </button>
  );
}

const field = "h-9 w-full border border-card-muted/30 bg-transparent px-2.5 text-[16px] text-card-text outline-none focus:border-card-accent md:text-[13px]";

// Turn a client account into a shopper (New; they apply to be vetted): a shopper card plus the role
export function MakeShopper({ id, name, city }: { id: string; name: string; city: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [handle, setHandle] = useState("");
  const [shopperName, setShopperName] = useState(name === "No name" ? "" : name);
  const [shopperCity, setShopperCity] = useState(city);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const demo = useDemo();

  async function save() {
    if (demo) return setError(DEMO_NOTE);
    const h = handle.trim().toLowerCase();
    if (!/^[a-z0-9_]{2,30}$/.test(h)) return setError("Handle: letters, numbers or _ only.");
    if (!shopperName.trim() || !shopperCity.trim()) return setError("Add a name and city.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { error: e1 } = await supabase.from("shoppers").insert({ id, handle: h, name: shopperName.trim(), city: shopperCity.trim(), vetted: false });
    if (e1) {
      setBusy(false);
      return setError(e1.code === "23505" ? "That handle is taken." : e1.message);
    }
    const { error: e2 } = await supabase.from("profiles").update({ role: "shopper" }).eq("id", id);
    setBusy(false);
    if (e2) return setError(e2.message);
    router.refresh();
  }

  if (!open) {
    return (
      <button type="button" onClick={() => setOpen(true)} className={`${small} mt-2.5 border border-card-accent text-card-heading`}>
        Make shopper
      </button>
    );
  }
  return (
    <div className="mt-2.5 grid grid-cols-3 gap-1.5">
      <input value={handle} onChange={(e) => setHandle(e.target.value)} placeholder="handle" className={field} />
      <input value={shopperName} onChange={(e) => setShopperName(e.target.value)} placeholder="Name" className={field} />
      <input value={shopperCity} onChange={(e) => setShopperCity(e.target.value)} placeholder="City" className={field} />
      {error && (
        <p role="alert" className="col-span-3 text-[12px] text-card-down">
          {error}
        </p>
      )}
      <button type="button" onClick={save} disabled={busy} className={`${small} col-span-2 bg-card-accent text-card-accent-text`}>
        {busy ? "One moment…" : "Make shopper"}
      </button>
      <button type="button" onClick={() => setOpen(false)} className={`${small} border border-card-accent text-card-heading`}>
        Cancel
      </button>
    </div>
  );
}

// A vetting request: approve (Vetted badge) or decline (they can apply again)
export function VetRequest({ id }: { id: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const demo = useDemo();
  async function decide(ok: boolean) {
    if (demo) return alert(DEMO_NOTE);
    setBusy(true);
    const { error } = await createClient()
      .from("shoppers")
      .update(ok ? { vetted: true, vetting_applied_at: null } : { vetting_applied_at: null })
      .eq("id", id);
    setBusy(false);
    if (error) return alert(error.message);
    router.refresh();
  }
  return (
    <span className="flex flex-none gap-1.5">
      <button type="button" disabled={busy} onClick={() => decide(true)} className={`${small} bg-card-accent text-card-accent-text`}>
        Approve
      </button>
      <button type="button" disabled={busy} onClick={() => decide(false)} className={`${small} border border-card-accent text-card-heading`}>
        Decline
      </button>
    </span>
  );
}
