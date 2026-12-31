import { siInstagram, siPinterest, siTiktok, siX } from "simple-icons";
import { LIVE_SOCIALS } from "@/lib/site";

// The hamburger menu: only things that aren't reachable anywhere else
// (no Home, Heat, Request, Shoppers or Profile here), plus the short info
// pages it opens.
// Page text is placeholder copy for now: the final policies need a proper
// legal review before launch.

export type InfoPage = {
  slug: string;
  title: string;
  intro: string;
  points: string[];
  story?: string[]; // told in paragraphs instead of numbered points, ending on the motto
  emails?: { label: string; address: string }[];
};

export const INFO_PAGES: InfoPage[] = [
  {
    slug: "how-it-works",
    title: "How it works",
    intro: "You name the piece. A vetted shopper finds it, checks it and quotes you.",
    points: [
      "Send a request with a photo, link or description. Asking is free.",
      "A vetted shopper replies with a quote, usually within a day.",
      "Accept the quote. Payments aren't open yet. Once they are, your card is held when you accept and charged when your shopper starts sourcing. Pieces of CA$1,000 or more are charged when you accept.",
      "Your shopper sources it, checks it and ships it to you, tracked.",
    ],
  },
  {
    slug: "authenticity",
    title: "Authenticity promise",
    intro: "Every piece is checked before it reaches you.",
    points: [
      "Shoppers send detailed photos of the actual piece before it ships.",
      "Pieces are checked against known details for that brand and release.",
      "If it is not what you paid for, you get your money back.",
    ],
  },
  {
    slug: "shipping",
    title: "Shipping and delivery",
    intro: "Worldwide and tracked.",
    points: [
      "Your shopper adds the courier and tracking number when it ships. You get them by email and in your deal chat.",
      "Customs and import duties depend on your country.",
      "Your full address is only asked for at checkout.",
    ],
  },
  {
    slug: "returns",
    title: "Returns and refunds",
    intro: "Sourced pieces are bought for you, so returns work a little differently. (Placeholder: full policy before launch.)",
    points: [
      "Cancel for free until your shopper starts sourcing.",
      "If your shopper doesn't start within 3 days, the deal is cancelled by itself and you get a full refund.",
      "Once sourcing starts, you can ask to cancel (once per stage). Your shopper has 24 hours to answer, or it cancels automatically. If the piece is already bought, our team decides.",
      "If your shopper declines, they give a reason, and you can ask our team to review it once.",
      "If your shopper can't get the piece, or it doesn't pass their check, you get a full refund.",
      "If you change your mind after your card is charged, you get your money back, minus the card fee.",
      "Once the shopper has sent a piece, nobody can cancel. Use Report a problem in your deal chat: it opens a case with our team.",
      "Lost in shipping: full refund once tracking confirms it. Fake: full refund once it's sent back.",
      "Not as described: full refund if you send it back, or a part refund if you keep it.",
      "Changed your mind after it shipped: no refund.",
      "Our team reviews every report, and the deal is on hold until we decide.",
      "Refunds go back to the way you paid.",
    ],
  },
  {
    slug: "fees",
    title: "Fees",
    intro: "No hidden costs. Everything is in the quote.",
    points: [
      "Requests are free.",
      "Payments aren't open yet. You'll pay by card, and see the full total with our service fee first. Crypto payments come later.",
      "Each quote shows the piece price, the shopper's fee and shipping.",
      "You only pay when you accept a quote.",
    ],
  },
  {
    slug: "help",
    title: "Help",
    intro: "Questions about a request, an order or your account.",
    points: [
      "Check the status of any order in Orders.",
      "Message your shopper from the order page.",
      "Still stuck? Contact us and a real person will reply.",
    ],
  },
  {
    slug: "contact",
    title: "Contact us",
    intro: "We usually reply within a day.",
    points: ["Signed in? Tap Message our team in your Profile. You can also email us."],
    // placeholder addresses until the company mailboxes are set up
    emails: [
      { label: "General", address: "hello@coulditbethis.com" },
      { label: "Help with an order", address: "support@coulditbethis.com" },
      { label: "Shoppers", address: "shoppers@coulditbethis.com" },
      { label: "Press and partnerships", address: "press@coulditbethis.com" },
    ],
  },
  {
    slug: "about",
    title: "About us",
    intro: "The personal shopping marketplace for luxury, streetwear, rare collabs, sports and every world in between, wherever you are.",
    points: [],
    story: [
      "It started in Toronto, with a pair of Chrome Hearts UGGs we couldn't get.",
      "Sold out here. Wrong size there. Triple the price everywhere else. If you love SWAG, you know the feeling.",
      "We've got friends in London and France, and it hit us: the thing you want is probably sitting in a shop in somebody else's city. You just need the right person there.",
      "So we built a way to reach them. Tell us what you're after, and personal shoppers send you quotes. You pick one, they track it down, and it shows up at your door.",
      "Sneakers, watches, match-day shirts, vintage, art, cosplay. Whatever you're into, no judgement. If it matters to you, it's worth the hunt.",
      "Made for the whole world.",
    ],
  },
  {
    slug: "terms",
    title: "Terms of service",
    intro: "The rules for using CouldItBeThis.",
    points: ["Full terms will be published before launch."],
  },
  {
    slug: "privacy",
    title: "Privacy policy",
    intro: "What we collect, why, and how you stay in control.",
    points: ["We only collect what we need to source and deliver your pieces.", "We count how many people open each piece. No cookie is used and your IP address isn't kept.", "Full policy will be published before launch."],
  },
  {
    slug: "cookies",
    title: "Cookie policy",
    intro: "How we use cookies.",
    points: ["Only essential cookies unless you agree to more.", "Full policy will be published before launch."],
  },
];

type MenuLink = { href: string; label: string; blurb?: string; newTab?: boolean };

// Big tiles at the top of the menu
export const MENU_FEATURED: MenuLink[] = [
  { href: "/info/how-it-works", label: "How it works", blurb: "Request, quote, delivered" },
  { href: "/info/authenticity", label: "Authenticity", blurb: "Every piece checked" },
  // on the shopper side, which is its own app: a new tab (see MenuDrawer)
  { href: "/shopper/apply?from=app", label: "Become a shopper", blurb: "Source pieces, get paid", newTab: true },
];

// Help, as a short list
export const MENU_HELP: MenuLink[] = [
  { href: "/faq", label: "FAQ" },
  { href: "/info/shipping", label: "Shipping and delivery" },
  { href: "/info/returns", label: "Returns and refunds" },
  { href: "/info/fees", label: "Fees and payments" },
  { href: "/info/contact", label: "Contact us" },
];

// Small links at the bottom
export const MENU_SMALL: MenuLink[] = [
  { href: "/info/about", label: "About" },
  { href: "/info/terms", label: "Terms" },
  { href: "/info/privacy", label: "Privacy" },
  { href: "/info/cookies", label: "Cookies" },
];

// The social pages we've made (lib/site.ts), with each app's own icon
// (Simple Icons, free to use).
const ICONS = { instagram: siInstagram.path, tiktok: siTiktok.path, x: siX.path, pinterest: siPinterest.path };
export const SOCIALS = LIVE_SOCIALS.map((s) => ({ label: s.label, href: s.href, icon: ICONS[s.id] }));
