"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import type { DealChat } from "@/lib/chats";
import { createClient } from "@/lib/supabase/client";

// Placeholder until the Google Business Profile exists: then swap in its
// "Ask for reviews" link (g.page/r/...). Shopper ratings stay in the app.
const GOOGLE_REVIEW_URL = "https://www.google.com/search?q=CouldItBeThis+reviews";

const WORDS = ["Tap a star", "Poor", "Okay", "Good", "Great", "Perfect"];

// The client's last step: a solid "Item arrived" button. It opens a rating
// box: stars are required, a note is optional. Sending it rates the shopper
// and finishes the deal (pays the shopper, closes the chat) in one go.
export function FinishDeal({ chat, onFinished }: { chat: DealChat; onFinished: () => void }) {
  const [open, setOpen] = useState(false);
  return (
    <div className="border-t border-card-muted/15 p-2 empty:hidden">
      {chat.status === "active" && (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-9 w-full bg-card-accent text-[12px] font-semibold text-card-accent-text"
      >
        Item arrived: rate and finish
      </button>
      )}
      {open && <FinishSheet chat={chat} onFinished={onFinished} onClose={() => setOpen(false)} />}
    </div>
  );
}

function FinishSheet({ chat, onFinished, onClose }: { chat: DealChat; onFinished: () => void; onClose: () => void }) {
  const router = useRouter();
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [done, setDone] = useState(false);
  const [gave, setGave] = useState(0); // the stars given, kept for the thank-you
  const shown = hover || stars;
  const needsRating = !chat.rated;

  async function submit() {
    if (needsRating && !stars) return setError("Choose a star rating to finish.");
    setBusy(true);
    setError("");
    const supabase = createClient();
    if (needsRating) {
      const { error } = await supabase
        .from("ratings")
        .insert({ deal_id: chat.id, shopper_id: chat.other.id, stars, note: note.trim() || null });
      if (error) {
        setBusy(false);
        return setError("Couldn't save your rating. Try again.");
      }
    }
    const { error } = await supabase.rpc("close_deal", { p_deal: chat.id, p_outcome: "completed" });
    setBusy(false);
    if (error) return setError(error.message);
    setGave(needsRating ? stars : 0);
    onFinished();
    setDone(true); // stay in the popup and say thanks
  }

  // closing after it's finished: reload the chat, now ended
  function close() {
    if (done) router.refresh();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" role="dialog" aria-modal="true" aria-label="Rate and finish">
      <div className="w-full max-w-[440px] bg-card p-4 text-card-text" style={{ paddingBottom: "calc(16px + env(safe-area-inset-bottom, 0px))" }}>
        {done ? (
          <>
            <h2 className="text-[14px] font-semibold text-card-heading">Thanks!</h2>
            <p className="mt-1 text-[12px] text-card-muted">
              {gave ? `You gave ${chat.other.name} ${gave} ${gave === 1 ? "star" : "stars"}. ` : ""}
              The deal is finished and your shopper has been paid.
            </p>
            <a
              href={GOOGLE_REVIEW_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex h-9 w-full items-center justify-center border border-card-accent text-[12px] font-semibold text-card-heading"
            >
              Review us on Google
            </a>
            <button type="button" onClick={close} className="mt-3 h-9 w-full bg-card-accent text-[12px] font-semibold text-card-accent-text">
              Close
            </button>
          </>
        ) : (
        <>
        <h2 className="text-[14px] font-semibold text-card-heading">
          {needsRating ? `How was ${chat.other.name}?` : "Finish this deal?"}
        </h2>
        <p className="mt-1 text-[12px] text-card-muted">
          Finishing confirms the piece arrived as described. Your shopper gets paid and the chat closes. You can&apos;t report a
          problem after this.
        </p>

        {needsRating && (
          <>
            <div className="mt-3 flex items-center gap-1.5" onMouseLeave={() => setHover(0)}>
              {[1, 2, 3, 4, 5].map((n) => (
                <button
                  key={n}
                  type="button"
                  aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
                  aria-pressed={stars === n}
                  onClick={() => {
                    setStars(n);
                    setError("");
                  }}
                  onMouseEnter={() => setHover(n)}
                  className={`grid size-9 place-items-center border text-[16px] ${n <= shown ? "border-card-accent bg-card-accent text-card-accent-text" : "border-card-muted/30 text-card-muted"}`}
                >
                  ★
                </button>
              ))}
            </div>
            <p className="pt-1.5 text-[11px] font-medium text-card-muted">
              {WORDS[shown]} <span className="font-normal">· required</span>
            </p>
            <textarea
              rows={2}
              maxLength={500}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Add feedback (optional)"
              className="mt-2 w-full border border-card-muted/30 bg-transparent px-3 py-2 text-[16px] outline-none placeholder:text-card-muted focus:border-card-accent md:text-[12px]"
            />
            <p className="pt-1 text-[10px] text-card-muted">Shown on their profile with your first name.</p>
          </>
        )}

        {error && <p className="mt-2 text-[11px] text-card-down">{error}</p>}

        <div className="mt-3 grid grid-cols-2 gap-2">
          <button type="button" onClick={close} className="h-9 border border-card-accent text-[12px] font-semibold text-card-heading">
            Not yet
          </button>
          <button
            type="button"
            disabled={busy || (needsRating && !stars)}
            onClick={submit}
            className="h-9 bg-card-accent text-[12px] font-semibold text-card-accent-text disabled:opacity-50"
          >
            {busy ? "One moment…" : needsRating ? "Rate and finish" : "Finish deal"}
          </button>
        </div>
        </>
        )}
      </div>
    </div>
  );
}
