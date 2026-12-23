// Items never show a price. They show one of three statuses instead.
export type ItemStatus = "sourceable" | "rare" | "resale";

const LABELS: Record<ItemStatus, string> = {
  sourceable: "Sourceable",
  rare: "Rare",
  resale: "Resale",
};

export const statusLabel = (status: ItemStatus) => LABELS[status];
