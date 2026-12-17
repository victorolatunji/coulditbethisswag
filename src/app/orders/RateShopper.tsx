"use client";

import { useState } from "react";

const WORDS = ["", "Poor", "Okay", "Good", "Great", "Perfect"];

// After a deal is delivered, the client rates their shopper (1 to 5 stars,
// plus an optional note). `onSend` saves it; it returns an error message
// if saving failed. Without it (sample orders) nothing is saved.
export function RateShopper({
  name,
  onSend,
}: {
  name: string;
  onSend?: (stars: number, note: string) => Promise<string | null>;
}) {
  const [stars, setStars] = useState(0);
  const [hover, setHover] = useState(0);
  const [note, setNote] = useState("");
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  if (sent) {
    return (
      <p className="border-t border-card-muted/15 px-4 py-3 text-[12.5px] font-medium">
        Thanks. You gave {name} {stars} {stars === 1 ? "star" : "stars"}.
      </p>
    );
  }

  const shown = hover || stars;
  return (
    <div className="border-t border-card-muted/15 px-4 py-3">
      <p className="text-[12.5px] font-semibold">How was {name}?</p>
      <div className="flex items-center gap-1 pt-1.5" onMouseLeave={() => setHover(0)}>
        {[1, 2, 3, 4, 5].map((n) => (
          <button
            key={n}
            type="button"
            aria-label={`${n} ${n === 1 ? "star" : "stars"}`}
            aria-pressed={stars === n}
            onClick={() => setStars(n)}
            onMouseEnter={() => setHover(n)}
            className={`grid size-9 place-items-center border text-[18px] ${n <= shown ? "border-card-accent bg-card-accent text-card-accent-text" : "border-card-muted/30 text-card-muted"}`}
          >
            ★
          </button>
        ))}
        <span className="pl-2 text-[12px] text-card-muted">{WORDS[shown]}</span>
      </div>
      {stars > 0 && (
        <form
          onSubmit={async (e) => {
            e.preventDefault();
            if (onSend) {
              setBusy(true);
              setError("");
              const err = await onSend(stars, note.trim());
              setBusy(false);
              if (err) return setError(err);
            }
            setSent(true);
          }}
          className="pt-2.5"
        >
          <textarea
            rows={2}
            maxLength={500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            placeholder="Add a note (optional)"
            className="w-full border border-card-muted/30 bg-transparent px-3 py-2 text-[13px] outline-none placeholder:text-card-muted focus:border-card-accent"
          />
          {error && <p className="pt-1 text-[12px] text-card-down">{error}</p>}
          <button
            type="submit"
            disabled={busy}
            className="mt-2 h-9 bg-card-accent px-4 text-[12.5px] font-semibold text-card-accent-text disabled:opacity-60"
          >
            {busy ? "Sending…" : "Send rating"}
          </button>
        </form>
      )}
    </div>
  );
}
