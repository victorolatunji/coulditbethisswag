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

// Pages where people browse, so search is offered there (phone and web).
// Pages like Request, Orders and Me show only the menu.
export function hasSearch(path: string) {
  return path === "/" || path === "/search" || path === "/shoppers" || path.startsWith("/p/");
}

// Pages with fine lines and small numbers (the Heat Chart) get a plain
// colour fade at the edges instead of a blur, so nothing looks smudged.
export function plainFade(path: string) {
  return path === "/heat";
}
