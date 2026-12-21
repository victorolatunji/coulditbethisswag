// Destinations for the web top bar (TopNav).
// The phone menu (BottomNav) keeps its own short list: Home, Heat, ?, Orders, Profile.
export const NAV_ITEMS: { href: string; label: string; isRequest?: boolean; webOnly?: boolean }[] = [
  { href: "/", label: "Home" },
  { href: "/heat", label: "Heat" },
  { href: "/shoppers", label: "Shoppers", webOnly: true },
  { href: "/request", label: "Request", isRequest: true },
  { href: "/orders", label: "Orders" },
  { href: "/me", label: "Profile" },
];

// The shopper side keeps the same bars with its own items. The "?" in the
// middle (phone) and on the right (web) opens the requests to quote on.
export const SHOPPER_ITEMS: { href: string; label: string; isRequest?: boolean }[] = [
  { href: "/shopper", label: "Home" },
  { href: "/shopper/quotes", label: "Quotes" },
  { href: "/shopper/requests", label: "Requests", isRequest: true },
  { href: "/shopper/deals", label: "Deals" },
  { href: "/shopper/profile", label: "Profile" },
];

// The admin side: its own app, same bars. The "?" opens Reviews
// (cancel requests the client asked our team to look at).
export const ADMIN_ITEMS: { href: string; label: string; isRequest?: boolean }[] = [
  { href: "/admin", label: "Home" },
  { href: "/admin/reports", label: "Reports" },
  { href: "/admin/reviews", label: "Reviews", isRequest: true },
  { href: "/admin/deals", label: "Deals" },
  { href: "/admin/accounts", label: "Accounts" },
];

// Pages where people browse, so search is offered there (phone and web).
// Pages like Request, Orders and Me show only the menu.
export function hasSearch(path: string) {
  return path === "/" || path === "/search";
}

// The soft blur at the top and bottom edges only belongs on Home. Every
// other page gets a plain, thin colour fade.
export function softBlur(path: string) {
  return path === "/";
}
