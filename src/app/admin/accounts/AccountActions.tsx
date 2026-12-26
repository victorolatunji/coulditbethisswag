"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { refreshBadges } from "@/lib/badges";
import { cityCountry } from "@/lib/cities";
import { createClient } from "@/lib/supabase/client";

const small = "h-7 px-3 text-[11px] font-semibold disabled:opacity-60";

// Give a shopper the Vetted badge, or take it away (every shopper can quote)
export function VetButton({ id, vetted }: { id: string; vetted: boolean }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  async function toggle() {
    if (vetted && !confirm("Remove the Vetted badge? They can still quote, as a New shopper.")) return;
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

const field = "h-8 w-full border border-card-muted/30 bg-transparent px-2.5 text-[12px] text-card-text outline-none focus:border-card-accent md:text-[11px]";

// Turn a client account into a shopper (New; they apply to be vetted): a shopper card plus the role
export function MakeShopper({ id, name, city }: { id: string; name: string; city: string }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [shopperName, setShopperName] = useState(name === "No name" ? "" : name);
  const [shopperCity, setShopperCity] = useState(city);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  async function save() {
    if (!shopperName.trim() || !shopperCity.trim()) return setError("Add a name and city.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    // a temporary username: they choose their own the first time they open the shopper side
    const temp = `new_${id.replace(/-/g, "").slice(0, 12)}`;
    const { error: e1 } = await supabase.from("shoppers").insert({ id, handle: temp, handle_chosen: false, name: shopperName.trim(), city: cityCountry(shopperCity), vetted: false });
    if (e1) {
      setBusy(false);
      return setError(e1.message);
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
    <div className="mt-2.5 grid w-full grid-cols-2 gap-1.5">
      <input value={shopperName} onChange={(e) => setShopperName(e.target.value)} placeholder="Name" className={field} />
      <input value={shopperCity} onChange={(e) => setShopperCity(e.target.value)} placeholder="City" className={field} />
      {error && (
        <p role="alert" className="col-span-2 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <button type="button" onClick={save} disabled={busy} className={`${small} bg-card-accent text-card-accent-text`}>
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
  async function decide(ok: boolean) {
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

// Someone applying to be a shopper. Both answers send them an email.
export function ApplicationButtons({ id, name }: { id: string; name: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  async function decide(ok: boolean) {
    if (!confirm(ok ? `Make ${name} a shopper? We email them.` : `Decline ${name}? We email them, and they can apply again in 30 days.`)) return;
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("decide_application", { p_id: id, p_ok: ok });
    setBusy(false);
    if (error) return setError(error.message);
    refreshBadges();
    router.refresh();
  }
  return (
    <>
      {error && (
        <p role="alert" className="mt-2 text-[11px] text-card-down">
          {error}
        </p>
      )}
      <div className="mt-3 flex gap-1.5">
        <button type="button" disabled={busy} onClick={() => decide(true)} className={`${small} bg-card-accent text-card-accent-text`}>
          Approve
        </button>
        <button type="button" disabled={busy} onClick={() => decide(false)} className={`${small} border border-card-accent text-card-heading`}>
          Decline
        </button>
      </div>
    </>
  );
}
