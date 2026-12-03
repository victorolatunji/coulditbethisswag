// Items never show a price. They show one of three statuses instead.
export type ItemStatus = "sourceable" | "rare" | "resale";

const LABELS: Record<ItemStatus, string> = {
  sourceable: "Sourceable",
  rare: "Rare",
  resale: "Resale only",
};

const STYLES: Record<ItemStatus, string> = {
  // white pill, cobalt text and outline
  sourceable: "bg-white text-cobalt shadow-[inset_0_0_0_1.5px_var(--cobalt)]",
  // ink pill
  rare: "bg-ink text-white",
  // cobalt pill
  resale: "bg-cobalt text-white",
};

export function StatusPill({ status, className = "" }: { status: ItemStatus; className?: string }) {
  return (
    <span
      className={`inline-flex h-[22px] items-center rounded-full px-2.5 text-[11px] font-bold ${STYLES[status]} ${className}`}
    >
      {LABELS[status]}
    </span>
  );
}
