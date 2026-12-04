// Deal chats (sample). When a client accepts a shopper's quote, a chat
// opens for that deal, named after it, with the deal summary pinned on top.
// It closes and clears when the deal ends (finished, cancelled or refunded).
// A client can have at most 3 open chats. Live messages come with Supabase.

export const MAX_CHATS = 3;

export const DEAL_STAGES = ["Accepted", "Sourcing", "Checked", "Shipped", "Delivered"] as const;

export type ChatMessage = { from: "me" | "shopper" | "system"; text: string; time: string };

export type DealChat = {
  id: string;
  requestId: string;
  shopper: string; // shopper handle
  title: string; // the deal summary, used as the chat name
  details: { label: string; value: string }[];
  stage: number; // index in DEAL_STAGES
  messages: ChatMessage[];
};

export const CHATS: DealChat[] = [
  {
    id: "c1",
    requestId: "r4",
    shopper: "ade",
    title: "Box logo hoodie, FW25, size M",
    details: [
      { label: "Piece", value: "Supreme Box logo hoodie, FW25" },
      { label: "Size", value: "M" },
      { label: "Condition", value: "Brand new" },
      { label: "Agreed quote", value: "$540 incl. shipping" },
      { label: "Delivery", value: "London, UK" },
    ],
    stage: 1,
    messages: [
      { from: "system", text: "You accepted Ade's quote. This chat is for this deal only.", time: "Mon 10:02" },
      { from: "shopper", text: "Thanks! I have two boutique contacts holding size M. I'll confirm by tonight.", time: "Mon 10:05" },
      { from: "me", text: "Great. Grey or black is fine, black preferred.", time: "Mon 10:07" },
      { from: "shopper", text: "Black it is. I'll send photos of the tags and stitching before I buy.", time: "Mon 10:09" },
    ],
  },
  {
    id: "c2",
    requestId: "r5",
    shopper: "jay",
    title: "Steel diver, box and papers",
    details: [
      { label: "Piece", value: "Swiss steel diver, full set" },
      { label: "Condition", value: "Like new" },
      { label: "Agreed quote", value: "$6,200 incl. insured shipping" },
      { label: "Delivery", value: "Toronto, CA" },
    ],
    stage: 3,
    messages: [
      { from: "system", text: "You accepted Jay's quote. This chat is for this deal only.", time: "26 Nov" },
      { from: "shopper", text: "Watch checked: serial matches the papers, movement serviced last year.", time: "28 Nov" },
      { from: "system", text: "Jay marked the piece as checked.", time: "28 Nov" },
      { from: "shopper", text: "Shipped with insured tracking. It should land Thursday.", time: "Yesterday" },
      { from: "system", text: "Jay marked the deal as shipped.", time: "Yesterday" },
    ],
  },
];
