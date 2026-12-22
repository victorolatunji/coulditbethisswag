import type { AdminClient, AdminDeal, AdminFlag, AdminReport, AdminShopper } from "@/lib/admin";
import type { ChatMessage } from "@/lib/chats";

// Sample data for the admin demo (ADMIN_DEMO=1): made-up people and deals,
// so the admin side can be explored without signing in. Nothing here is real
// and nothing saves.

const ago = (h: number) => new Date(Date.now() - h * 3600_000).toISOString();

const C1 = "demo-client-1";
const C2 = "demo-client-2";
const S1 = "demo-shopper-1";
const S2 = "demo-shopper-2";

const DEALS: AdminDeal[] = [
  { id: "demo-deal-1", title: "Jordan 4 Retro “Black Cat”, UK 9", client: "Ada Okafor", shopper: "Mika Tanaka", stage: "Sourcing", status: "active", flag: "Review waiting", total: "£412.00", at: ago(30) },
  { id: "demo-deal-2", title: "Chrome Hearts cross pendant", client: "Leo Martins", shopper: "Sami Haddad", stage: "Shipped", status: "active", flag: "Problem reported", total: "$1,280.00", at: ago(120) },
  { id: "demo-deal-3", title: "Arc'teryx Alpha SV, M", client: "Ada Okafor", shopper: "Sami Haddad", stage: "Checked", status: "active", flag: null, total: "€690.00", at: ago(8) },
  { id: "demo-deal-4", title: "Vintage Bape camo hoodie, L", client: "Leo Martins", shopper: "Mika Tanaka", stage: "Delivered", status: "completed", flag: null, total: "£260.00", at: ago(400) },
];

const MESSAGES: Record<string, ChatMessage[]> = {
  "demo-deal-1": [
    { id: 1, sender_id: null, kind: "system", body: "Deal started. Quote accepted.", created_at: ago(30) },
    { id: 2, sender_id: S1, kind: "user", body: "On it. Checking two stores in Tokyo today.", created_at: ago(29) },
    { id: 3, sender_id: C1, kind: "user", body: "Thanks! How long do you think?", created_at: ago(28) },
    { id: 4, sender_id: S1, kind: "user", body: "Message me on ••• and I can do it cheaper", created_at: ago(26) },
    { id: 5, sender_id: null, kind: "system", body: "Keep chats and payments in the app to stay protected. Contact details are hidden.", created_at: ago(26) },
    { id: 6, sender_id: null, kind: "system", body: "Cancel requested: Taking too long.", created_at: ago(10) },
    { id: 7, sender_id: null, kind: "system", body: "Shopper declined the cancel: Already bought it.", created_at: ago(9) },
    { id: 8, sender_id: null, kind: "system", body: "The client asked our team to review it.", created_at: ago(6) },
  ],
  "demo-deal-2": [
    { id: 1, sender_id: null, kind: "system", body: "Deal started. Quote accepted.", created_at: ago(120) },
    { id: 2, sender_id: S2, kind: "user", body: "Found it in a store in Dubai. Checking it now.", created_at: ago(110) },
    { id: 3, sender_id: null, kind: "system", body: "Checked. The piece is real.", created_at: ago(90) },
    { id: 4, sender_id: null, kind: "system", body: "Shipped. Tracking added.", created_at: ago(70) },
    { id: 5, sender_id: C2, kind: "user", body: "It came, but the chain looks shorter than in the photos.", created_at: ago(21) },
    { id: 6, sender_id: null, kind: "system", body: "Problem reported: Not as described.", created_at: ago(20) },
  ],
  "demo-deal-3": [
    { id: 1, sender_id: null, kind: "system", body: "Deal started. Quote accepted.", created_at: ago(60) },
    { id: 2, sender_id: S2, kind: "user", body: "Follow my page ••• for more", created_at: ago(50) },
    { id: 3, sender_id: null, kind: "system", body: "Keep chats and payments in the app to stay protected. Contact details are hidden.", created_at: ago(50) },
    { id: 4, sender_id: C1, kind: "user", body: "Can I pay with PayPal?", created_at: ago(49) },
    { id: 5, sender_id: S2, kind: "user", body: "Payments stay in the app. Got your size in stock, checking it today.", created_at: ago(40) },
    { id: 6, sender_id: null, kind: "system", body: "Checked. The piece is real.", created_at: ago(8) },
  ],
  "demo-deal-4": [
    { id: 1, sender_id: null, kind: "system", body: "Deal started. Quote accepted.", created_at: ago(420) },
    { id: 2, sender_id: S1, kind: "user", body: "Got it from a vintage store in Harajuku.", created_at: ago(410) },
    { id: 3, sender_id: null, kind: "system", body: "Shipped. Tracking added.", created_at: ago(405) },
    { id: 4, sender_id: null, kind: "system", body: "Delivered. Rated 5★.", created_at: ago(400) },
  ],
};

export function deals() {
  return { open: DEALS.filter((d) => d.status === "active"), ended: DEALS.filter((d) => d.status !== "active") };
}

export function deal(id: string) {
  const d = DEALS.find((x) => x.id === id);
  if (!d) return null;
  return {
    ...d,
    clientId: d.client === "Ada Okafor" ? C1 : C2,
    shopperId: d.shopper === "Mika Tanaka" ? S1 : S2,
    stageIndex: ["Accepted", "Sourcing", "Checked", "Shipped", "Delivered"].indexOf(d.stage),
    endReason: d.status === "completed" ? "completed" : null,
    request: { brand: null, size: "UK 9", condition: "brand_new", ship_to: "London, UK" },
    messages: MESSAGES[id] ?? [{ id: 1, sender_id: null, kind: "system" as const, body: "Deal started. Quote accepted.", created_at: d.at }],
  };
}

export function reviews() {
  return [
    {
      ...DEALS[0],
      reason: "too_slow",
      askedAt: ago(6),
      history: ["Cancel requested: Taking too long.", "Shopper declined the cancel: Already bought it.", "The client asked our team to review it."],
    },
  ];
}

const REPORTS: AdminReport[] = [
  {
    id: "demo-report-1",
    dealId: "demo-deal-2",
    title: DEALS[1].title,
    client: "Leo Martins",
    shopper: "Sami Haddad",
    kind: "not_as_described",
    note: "The chain is shorter than the listing said and there's a scratch on the back.",
    photos: [],
    status: "open",
    refund: null,
    adminNote: null,
    total: "$1,280.00",
    currency: "USD",
    at: ago(20),
  },
  {
    id: "demo-report-2",
    dealId: "demo-deal-4",
    title: DEALS[3].title,
    client: "Leo Martins",
    shopper: "Mika Tanaka",
    kind: "lost",
    note: "Tracking hasn't moved in 9 days.",
    photos: [],
    status: "refunded",
    refund: null,
    adminNote: "Carrier confirmed it's lost.",
    total: "£260.00",
    currency: "GBP",
    at: ago(300),
  },
];

export function reports(id?: string) {
  return id ? REPORTS.filter((r) => r.id === id) : REPORTS;
}

export function flags(): AdminFlag[] {
  return [
    {
      id: "demo-flag-1",
      dealId: "demo-deal-1",
      title: DEALS[0].title,
      who: "Mika Tanaka",
      isShopper: true,
      original: "Message me on WhatsApp +44 7700 900123 and I can do it cheaper",
      reasons: ["phone", "words"],
      status: "open",
      appeal: null,
      appealStatus: null,
      at: ago(26),
    },
    {
      id: "demo-flag-2",
      dealId: "demo-deal-3",
      title: DEALS[2].title,
      who: "Sami Haddad",
      isShopper: true,
      original: "Follow my page @sami.finds for more",
      reasons: ["handle"],
      status: "strike",
      appeal: "I only meant to show my past finds, not to take the deal outside. Sorry.",
      appealStatus: "open",
      at: ago(50),
    },
    {
      id: "demo-flag-3",
      dealId: "demo-deal-3",
      title: DEALS[2].title,
      who: "Ada Okafor",
      isShopper: false,
      original: "Can I pay with PayPal?",
      reasons: ["words"],
      status: "dismissed",
      appeal: null,
      appealStatus: null,
      at: ago(60),
    },
  ];
}

export function accounts(): { shoppers: AdminShopper[]; clients: AdminClient[] } {
  return {
    shoppers: [
      { id: S1, name: "Mika Tanaka", handle: "mika", city: "Tokyo", vetted: true, flagged: false, cantGet: 0, rating: 4.9, finds: 148, applied: false, strikes: 0, suspended: false },
      { id: S2, name: "Sami Haddad", handle: "sami", city: "Dubai", vetted: false, flagged: false, cantGet: 1, rating: 4.7, finds: 6, applied: true, strikes: 1, suspended: false },
      { id: "demo-shopper-3", name: "Rosa Lind", handle: "rosa", city: "Stockholm", vetted: false, flagged: false, cantGet: 0, rating: null, finds: 0, applied: false, strikes: 0, suspended: false },
    ],
    clients: [
      { id: C1, name: "Ada Okafor", city: "London", role: "client", since: ago(900) },
      { id: C2, name: "Leo Martins", city: "Lisbon", role: "client", since: ago(500) },
      { id: S1, name: "Mika Tanaka", city: "Tokyo", role: "shopper", since: ago(2000) },
    ],
  };
}

export function counts() {
  return { reports: 1, reviews: 1, deals: 3, toVet: 1, flags: 2, drafts: 0 };
}
