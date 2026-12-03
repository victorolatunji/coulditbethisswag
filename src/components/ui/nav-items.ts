// One list of destinations, shared by the phone menu and the desktop menu,
// so the two versions never drift apart.
export const NAV_ITEMS = [
  { href: "/", label: "Home" },
  { href: "/heat", label: "Heat" },
  { href: "/request", label: "Request", isRequest: true },
  { href: "/orders", label: "Orders" },
  { href: "/me", label: "Me" },
];
