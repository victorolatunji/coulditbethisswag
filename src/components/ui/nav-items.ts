// One list of destinations, shared by the phone menu and the desktop menu,
// so the two versions never drift apart. webOnly items skip the phone dock
// (it only has room for five); phones reach them from Home.
export const NAV_ITEMS: { href: string; label: string; isRequest?: boolean; webOnly?: boolean }[] = [
  { href: "/", label: "Home" },
  { href: "/heat", label: "Heat" },
  { href: "/shoppers", label: "Shoppers", webOnly: true },
  { href: "/request", label: "Request", isRequest: true },
  { href: "/orders", label: "Orders" },
  { href: "/me", label: "Me" },
];
