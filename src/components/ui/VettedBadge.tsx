// The Vetted badge: a small square tag with a tick, in the brand's cobalt
// (white on dark backgrounds). `icon`: just the square tick, for tight spots.
// `on`: "card" on white cards, "page" on the cobalt page.
export function VettedBadge({ on = "card", icon = false, className = "" }: { on?: "card" | "page"; icon?: boolean; className?: string }) {
  const colours = on === "card" ? "bg-card-accent text-card-accent-text" : "bg-accent text-accent-text";
  return (
    <span
      title="Vetted shopper"
      aria-label="Vetted shopper"
      className={`inline-flex flex-none items-center gap-1 align-middle font-bold uppercase leading-none tracking-wide ${colours} ${icon ? "size-4 justify-center" : "px-1.5 py-[3px] text-[10px]"} ${className}`}
    >
      <svg width={icon ? 10 : 9} height={icon ? 10 : 9} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" aria-hidden="true">
        <path d="M2 6.5 4.8 9 10 3" />
      </svg>
      {!icon && "Vetted"}
    </span>
  );
}

// "New" for shoppers who aren't vetted yet: an outline tag, same size
export function NewBadge({ on = "card" }: { on?: "card" | "page" }) {
  return (
    <span
      className={`inline-flex flex-none items-center border px-1.5 py-[2px] align-middle text-[10px] font-bold uppercase leading-none tracking-wide ${on === "card" ? "border-card-muted/50 text-card-muted" : "border-line text-text"}`}
    >
      New
    </span>
  );
}

// On each rating: it comes from a finished deal. The same outline tag as New,
// with the Vetted tick.
export function VerifiedDeal() {
  return (
    <span className="inline-flex flex-none items-center gap-1 border border-line px-1.5 py-[2px] text-[10px] font-bold uppercase leading-none tracking-wide text-text">
      <svg width={9} height={9} viewBox="0 0 12 12" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="square" aria-hidden="true">
        <path d="M2 6.5 4.8 9 10 3" />
      </svg>
      Verified deal
    </span>
  );
}
