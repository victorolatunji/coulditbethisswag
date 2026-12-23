// Which side of the app an address belongs to. The sides never link to
// each other: the shopper side lives under /shopper, admin under /admin,
// everything else is the client side.
export type Side = "client" | "shopper" | "admin";

export function sideOf(path: string): Side {
  if (path === "/shopper" || path.startsWith("/shopper/")) return "shopper";
  if (path === "/admin" || path.startsWith("/admin/")) return "admin";
  return "client";
}

export const SIDE_HOME: Record<Side, string> = { client: "/", shopper: "/shopper", admin: "/admin" };
