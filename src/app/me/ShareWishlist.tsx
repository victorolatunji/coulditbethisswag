"use client";

import { useEffect, useState } from "react";
import { createClient } from "@/lib/supabase/client";

const SMALL = "h-7 text-[11px] text-text underline underline-offset-2 hover:text-heading disabled:opacity-60";

// Beside the Wishlist title. Share: the phone's own share box, or copies the
// link on web. The link is made the first time. Stop sharing (two taps)
// ends it for good. `token`: the link's secret part, null when not sharing.
export function ShareWishlist({ token: current, empty }: { token: string | null; empty: boolean }) {
  const [token, setToken] = useState(current);
  const [seen, setSeen] = useState(current);
  const [busy, setBusy] = useState(false);
  const [sure, setSure] = useState(false);
  const [note, setNote] = useState("");

  // the page loaded again with other news (stopped on another device, say)
  if (current !== seen) {
    setSeen(current);
    setToken(current);
  }

  useEffect(() => {
    if (!sure && !note) return;
    const t = setTimeout(() => {
      setSure(false);
      setNote("");
    }, 4000);
    return () => clearTimeout(t);
  }, [sure, note]);

  async function share() {
    setSure(false);
    setNote("");
    let link = token;
    if (!link) {
      setBusy(true);
      const { data, error } = await createClient().rpc("share_wishlist");
      setBusy(false);
      if (error || !data) return setNote("Couldn't share. Try again.");
      link = data as string;
      setToken(link);
    }
    const url = `${location.origin}/w/${link}`;
    try {
      if (navigator.share && matchMedia("(pointer: coarse)").matches) return await navigator.share({ title: "My wishlist", url });
      await navigator.clipboard.writeText(url);
      setNote("Link copied");
    } catch (e) {
      if (e instanceof Error && e.name === "AbortError") return; // closed the share box
      // on a slow connection the phone can want a fresh tap; the link is ready now
      setNote(token ? "Couldn't share. Try again." : "Link ready. Tap Share.");
    }
  }

  async function stop() {
    if (!sure) {
      setNote("");
      return setSure(true);
    }
    setBusy(true);
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user.id;
    const { error } = me ? await supabase.from("wishlist_shares").delete().eq("user_id", me) : { error: true };
    setBusy(false);
    setSure(false);
    if (error) return setNote("Couldn't stop. Try again.");
    setToken(null);
    setNote("Link is off");
  }

  return (
    <div className="flex items-center gap-3">
      <span role="status" className="text-[11px] text-text">{note}</span>
      {token && !note && (
        <button type="button" onClick={stop} disabled={busy} className={SMALL}>
          {sure ? "Tap again to stop" : "Stop sharing"}
        </button>
      )}
      {!empty && (
        <button type="button" onClick={share} disabled={busy} className="h-7 border border-line px-3 text-[11px] font-semibold text-heading disabled:opacity-60">
          Share
        </button>
      )}
    </div>
  );
}
