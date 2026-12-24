"use client";

import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { createClient } from "@/lib/supabase/client";
import { useOnLeave } from "@/lib/use-on-leave";

const canSend = () => !!navigator.share && matchMedia("(pointer: coarse)").matches; // phones and tablets
const linkOf = (token: string) => `${location.origin}/w/${token}`;
const send = (token: string) => navigator.share({ title: "My wishlist", url: linkOf(token) });
const copy = (token: string) => navigator.clipboard.writeText(linkOf(token));
const closedIt = (e: unknown) => e instanceof Error && e.name === "AbortError"; // closed the share box

// Has the link's picture drawn before anyone sends it: WhatsApp doesn't wait
// long for one. The page says where it is. Nothing breaks if this fails.
async function warm(token: string) {
  try {
    const page = await (await fetch(linkOf(token), { credentials: "omit" })).text();
    const picture = new DOMParser().parseFromString(page, "text/html").querySelector<HTMLMetaElement>('meta[property="og:image"]');
    if (picture) await fetch(new URL(new URL(picture.content).pathname + new URL(picture.content).search, location.origin), { credentials: "omit" });
  } catch {}
}

// The share icon beside the Wishlist title. The first tap makes the link and
// opens the phone's own share box, or copies the link on web. While it's
// shared the icon says so, and opens a small pop-up to send, copy or stop.
// `token`: the link's secret part, null when not sharing.
export function ShareWishlist({ token: current, empty }: { token: string | null; empty: boolean }) {
  const [token, setToken] = useState(current);
  const [seen, setSeen] = useState(current);
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);
  const [note, setNote] = useState("");
  const button = useRef<HTMLButtonElement>(null);
  useOnLeave(() => setOpen(false));

  // the page loaded again with other news (stopped on another device, say)
  if (current !== seen) {
    setSeen(current);
    setToken(current);
    if (!current) setOpen(false);
  }

  useEffect(() => {
    if (!note) return;
    const t = setTimeout(() => setNote(""), 4000);
    return () => clearTimeout(t);
  }, [note]);

  async function share() {
    setNote("");
    if (token) {
      if (!empty) void warm(token);
      return setOpen(true);
    }
    setBusy(true);
    const { data, error } = await createClient().rpc("share_wishlist");
    setBusy(false);
    if (error || !data) return setNote("Couldn't share. Try again.");
    const made = data as string;
    setToken(made);
    void warm(made);
    try {
      if (canSend()) return await send(made);
      await copy(made);
      setNote("Link copied");
    } catch (e) {
      // on a slow connection the phone wants a fresh tap: the pop-up has it
      if (!closedIt(e)) setOpen(true);
    }
  }

  function close() {
    setOpen(false);
    button.current?.focus();
  }

  if (!token && empty && !note) return null;
  return (
    <div className="flex items-center gap-3">
      <span role="status" className="text-[11px] text-text">{note}</span>
      {(token || !empty) && (
        <button
          ref={button}
          type="button"
          onClick={share}
          disabled={busy}
          aria-label={token ? "Shared. Sharing options" : "Share your wishlist"}
          className="relative flex h-7 min-w-8 items-center justify-center gap-1.5 border border-line px-2 text-[11px] font-semibold text-heading after:absolute after:-inset-2 hover:border-heading disabled:opacity-60"
        >
          {token && "Shared"}
          <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true">
            <path d="M12 15V3M8 6.5 12 3l4 3.5M8 10H5v11h14V10h-3" />
          </svg>
        </button>
      )}
      {open && token && (
        <Options
          token={token}
          empty={empty}
          onClose={close}
          onStopped={() => {
            setOpen(false);
            setToken(null);
            setNote("Link is off");
          }}
        />
      )}
    </div>
  );
}

const solid = "h-9 w-full bg-card-accent text-[12px] font-semibold text-card-accent-text disabled:opacity-60";
const outline = "h-9 w-full border border-card-accent text-[12px] font-semibold text-card-heading disabled:opacity-60";

function Options({ token, empty, onClose, onStopped }: { token: string; empty: boolean; onClose: () => void; onStopped: () => void }) {
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState("");
  const card = useRef<HTMLDivElement>(null);
  const sends = canSend();

  // the page behind stays still
  useEffect(() => {
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    card.current?.focus();
    return () => {
      root.style.overflow = before;
    };
  }, []);

  async function run(how: typeof send) {
    setError("");
    setCopied(false);
    try {
      await how(token);
      if (how === send) return onClose();
      setCopied(true);
    } catch (e) {
      if (!closedIt(e)) setError(how === send ? "Couldn't send. Try again." : "Couldn't copy. Try again.");
    }
  }

  async function stop() {
    setBusy(true);
    setError("");
    const supabase = createClient();
    const { data } = await supabase.auth.getSession();
    const me = data.session?.user.id;
    const { error } = me ? await supabase.from("wishlist_shares").delete().eq("user_id", me) : { error: true };
    setBusy(false);
    if (error) return setError("Couldn't stop. Try again.");
    onStopped();
  }

  return createPortal(
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Share your wishlist"
      onKeyDown={(e) => e.key === "Escape" && onClose()}
      onClick={(e) => e.target === e.currentTarget && onClose()}
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center"
    >
      <div
        ref={card}
        tabIndex={-1}
        className="w-full max-w-[440px] bg-card p-4 text-card-text outline-none md:max-w-[320px]"
        style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="flex items-center justify-between gap-3">
          <h2 className="text-[14px] font-semibold text-card-heading">Your wishlist is shared</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="-mr-2 grid size-8 flex-none place-items-center text-[16px] leading-none text-card-muted">
            ×
          </button>
        </div>
        <div className="mt-3 space-y-2">
          {!empty && sends && (
            <button type="button" onClick={() => run(send)} disabled={busy} className={solid}>
              Send link
            </button>
          )}
          {!empty && (
            <button type="button" onClick={() => run(copy)} disabled={busy} className={sends ? outline : solid}>
              <span aria-live="polite">{copied ? "Copied" : "Copy link"}</span>
            </button>
          )}
          <button type="button" onClick={stop} disabled={busy} className="h-9 w-full border border-card-down text-[12px] font-semibold text-card-down disabled:opacity-60">
            {busy ? "Stopping…" : "Stop sharing"}
          </button>
        </div>
        {error ? (
          <p role="alert" className="pt-2 text-[11px] text-card-down">{error}</p>
        ) : (
          <p className="pt-2 text-[11px] text-card-muted">Stopping turns this link off for good.</p>
        )}
      </div>
    </div>,
    document.body,
  );
}
