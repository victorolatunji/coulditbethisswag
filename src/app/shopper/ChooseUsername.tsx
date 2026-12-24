"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const OK = /^[a-z0-9_]{3,30}$/;

// New shoppers pick their own username the first time they open the
// shopper side. It shows on their profile link: coulditbethis.com/shoppers/name
export function ChooseUsername() {
  const router = useRouter();
  const [handle, setHandle] = useState("");
  const [free, setFree] = useState<null | boolean>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const h = handle.trim().toLowerCase();

  // check it's free as they type (after a short pause)
  useEffect(() => {
    if (!OK.test(h)) return;
    let gone = false;
    const t = setTimeout(async () => {
      const { data } = await createClient().rpc("handle_available", { p_handle: h });
      if (!gone) setFree(data === true);
    }, 300);
    return () => {
      gone = true;
      clearTimeout(t);
    };
  }, [h]);

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (!OK.test(h)) return setError("Use 3 to 30 letters, numbers or _.");
    setBusy(true);
    setError("");
    const { error } = await createClient().rpc("choose_handle", { p_handle: h });
    setBusy(false);
    if (error) return setError(error.message);
    router.refresh();
  }

  const hint = !h ? "" : !OK.test(h) ? "3 to 30 letters, numbers or _." : free === false ? "Taken. Try another." : free ? "Available." : "";

  return (
    <form onSubmit={save} className="pt-7 md:mx-auto md:max-w-[400px]">
      <h1 className="font-display text-[17px] text-heading">Choose your username</h1>
      <p className="pt-1 text-[12px] text-text">Clients see it on your profile link. You pick it once.</p>
      <div className="mt-4 flex h-10 items-center border border-line px-3 focus-within:border-heading">
        <span className="text-[13px] text-text">@</span>
        <input
          value={handle}
          onChange={(e) => {
            setHandle(e.target.value.replace(/\s/g, "").toLowerCase());
            setFree(null);
            setError("");
          }}
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          maxLength={30}
          placeholder="yourname"
          aria-label="Username"
          className="h-full flex-1 bg-transparent pl-1 text-[16px] text-heading outline-none md:text-[13px]"
        />
      </div>
      {(error || hint) && (
        <p role={error ? "alert" : "status"} className={`pt-1.5 text-[11px] ${error || free === false ? "text-down" : "text-text"}`}>
          {error || hint}
        </p>
      )}
      <button type="submit" disabled={busy || free === false} className="mt-4 h-10 w-full bg-accent text-[13px] font-semibold text-accent-text disabled:opacity-60">
        {busy ? "One moment…" : "Save username"}
      </button>
      {/* things to know before the first quote */}
      <div className="mt-6 border border-line p-3">
        <p className="text-[12px] font-semibold text-heading">Good to know</p>
        <p className="mt-1.5 bg-accent px-2.5 py-2 text-[11px] text-accent-text">
          <b className="block">Receipt required on every deal</b>
          Quote the item price you&apos;ll really pay. Once a client accepts and you&apos;ve bought it, send the receipt to our team. Your client never
          sees it. It must be within 5% of your quote. A
          fake, edited or AI-made receipt is a strike.
        </p>
        <ul className="mt-1.5 space-y-1 text-[11px] text-text">
          <li>Your fee can be up to 15% of the item price, or a small fixed amount on cheaper pieces. The quote form shows your limit.</li>
        </ul>
      </div>
    </form>
  );
}
