// Which side of the app an address belongs to. The sides never link to
// each other: the shopper side lives under /shopper, everything else is the
// client side. (This file reaches every visitor, so admin is not in it.)
export type Side = "client" | "shopper";

export function sideOf(path: string): Side {
  if (path === "/shopper" || path.startsWith("/shopper/")) return "shopper";
  return "client";
}

export const SIDE_HOME: Record<Side, string> = { client: "/", shopper: "/shopper" };
