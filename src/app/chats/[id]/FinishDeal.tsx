"use client";

import { useRouter, useSearchParams } from "next/navigation";
import { useRef, useState } from "react";
import type { DealChat } from "@/lib/chats";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";

// Placeholder until the Google Business Profile exists: then swap in its
// "Ask for reviews" link (g.page/r/...). Shopper ratings stay in the app.
const GOOGLE_REVIEW_URL = "https://www.google.com/search?q=CouldItBeThis+reviews";

const WORDS = ["Tap a star", "Poor", "Okay", "Good", "Great", "Perfect"];

// The client's last step: a solid "Confirm delivery and rate shopper" button. It opens a rating
// box: stars are required, a note is optional. Sending it rates the shopper
// and finishes the deal (pays the shopper, closes the chat) in one go. While
// it's still Shipped the same button asks "Has it arrived?", in case the shopper
// forgot to mark it Delivered. An alert or email opens the box by itself
// (?confirm=1).
export function FinishDeal({ chat, onFinished }: { chat: DealChat; onFinished: () => void }) {
  const reminded = useSearchParams().has("confirm");
  const [open, setOpen] = useState(reminded && chat.status === "active");
  return (
    <div className="border-t border-card-muted/15 p-2 empty:hidden">
      {chat.status === "active" && (
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text"
      >
        {chat.stage === 3 ? "Has it arrived? Confirm delivery" : "Confirm delivery and rate shopper"}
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
  const [error, setError] = useState("");
  // the thank-you shows as soon as you send; "sending" until it's saved
  const [sent, setSent] = useState<"" | "sending" | "done">("");
  const rated = useRef(false); // the rating is in, if finishing has to be repeated
  const arrived = useRef(chat.stage > 3); // marked Delivered, by them or just now
  const shown = hover || stars;
  // as it was on opening: the chat behind can reload while this is sending
  const [needsRating] = useState(!chat.rated);

  async function submit() {
    if (sent) return;
    if (needsRating && !stars) return setError("Choose a star rating first.");
    setError("");
    setSent("sending");
    onFinished(); // keep this pop-up while the chat behind it reloads
    const problem = await save().catch(() => "Couldn't send. Check your connection and try again.");
    if (!problem) return setSent("done");
    setSent(""); // back to the form, as you left it
    setError(problem);
  }

  // what went wrong, or null
  async function save() {
    const supabase = createClient();
    if (!arrived.current) {
      const { error } = await supabase.rpc("it_arrived", { p_deal: chat.id });
      if (error) return error.message;
      arrived.current = true;
    }
    if (needsRating && !rated.current) {
      const { error } = await supabase
        .from("ratings")
        .insert({ deal_id: chat.id, shopper_id: chat.other.id, stars, note: note.trim() || null });
      // 23505: it's already in
      if (error && error.code !== "23505") return "Couldn't save your rating. Try again.";
      rated.current = true;
    }
    const { error } = await supabase.rpc("close_deal", { p_deal: chat.id, p_outcome: "completed" });
    if (error && error.message !== "This deal is already closed") return error.message;
    if (chat.payState) tidyMoney();
    return null;
  }

  // closing after it's finished: reload the chat, now ended
  function close() {
    if (sent) router.refresh();
    onClose();
  }

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 md:items-center" role="dialog" aria-modal="true" aria-label="Confirm delivery and rate shopper">
      <div className="w-full max-w-[440px] bg-card p-3.5 text-card-text" style={{ paddingBottom: "calc(14px + env(safe-area-inset-bottom, 0px))" }}>
        {sent ? (
          <>
            <h2 className="text-[12px] font-semibold text-card-heading">Thanks!</h2>
            <p className="mt-0.5 text-[11px] text-card-muted">
              {needsRating ? `You gave ${chat.other.name} ${stars} ${stars === 1 ? "star" : "stars"}. ` : ""}
              {sent === "done" ? "The deal is finished." : "Finishing the deal…"}
            </p>
            <a
              href={GOOGLE_REVIEW_URL}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-3 flex h-8 w-full items-center justify-center border border-card-accent text-[11px] font-semibold text-card-heading"
            >
              Review us on Google
            </a>
            <button type="button" onClick={close} disabled={sent !== "done"} className="mt-2 h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-50">
              Close
            </button>
          </>
        ) : (
        <>
        <h2 className="text-[12px] font-semibold text-card-heading">
          Confirm delivery and rate shopper
        </h2>
        <p className="mt-0.5 text-[11px] text-card-muted">
          Your piece arrived as described. You can&apos;t report a problem after this.
        </p>

        {needsRating && (
          <>
            <p className="mt-3 text-[11px] font-semibold text-card-heading">How was {chat.other.name}?</p>
            <div className="mt-1.5 flex items-center gap-1.5" onMouseLeave={() => setHover(0)}>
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
                  className={`grid size-8 place-items-center border text-[13px] ${n <= shown ? "border-card-accent bg-card-accent text-card-accent-text" : "border-card-muted/30 text-card-muted"}`}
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
              className="mt-2 w-full border border-card-muted/30 bg-transparent px-2 py-1.5 text-[12px] outline-none placeholder:text-card-muted focus:border-card-accent md:text-[11px]"
            />
            <p className="pt-1 text-[10px] text-card-muted">Shown on their profile with your first name.</p>
          </>
        )}

        {error && <p className="mt-2 text-[11px] text-card-down">{error}</p>}

        <button
          type="button"
          disabled={needsRating && !stars}
          onClick={submit}
          className="mt-3 h-8 w-full bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-50"
        >
          Confirm delivery and rate shopper
        </button>
        <button type="button" onClick={close} className="mt-2 h-8 w-full border border-card-accent text-[11px] font-semibold text-card-heading">
          Not yet
        </button>
        </>
        )}
      </div>
    </div>
  );
}
