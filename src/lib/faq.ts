// Frequently asked questions, grouped. Placeholder answers that match how
// the app works today; review before launch (fees, timings, policies).

export type Faq = { q: string; a: string };
export type FaqGroup = { title: string; items: Faq[] };

export const FAQ: FaqGroup[] = [
  {
    title: "Requests and quotes",
    items: [
      { q: "Does it cost anything to ask?", a: "No. Sending a request is free. You only pay if you accept a shopper's quote." },
      { q: "Why don't I see prices?", a: "Rare and sourced pieces change price all the time, so every piece is quoted for you by a shopper, with the real price at that moment." },
      { q: "How fast will I get a quote?", a: "Usually within a day. Very rare pieces can take longer while shoppers check their contacts." },
      { q: "Can I ask for something that isn't on the app?", a: "Yes, that's what we're for. Send a photo, a link or a description and a shopper will look for it." },
      { q: "What's in a quote?", a: "The price of the piece, the shopper's fee and shipping, all shown before you accept." },
    ],
  },
  {
    title: "Authenticity",
    items: [
      { q: "How do you know a piece is real?", a: "Your shopper sends detailed photos of the actual piece, and it's checked against known details for that brand and release before it ships." },
      { q: "What if it turns out to be fake?", a: "If a piece isn't authentic or isn't as described, you get a full refund." },
    ],
  },
  {
    title: "Paying",
    items: [
      { q: "When do I pay?", a: "Only when you accept a quote. Your money is held safely until the piece is checked." },
      { q: "How can I pay?", a: "By card and Apple Pay. Crypto payments are coming soon." },
      { q: "Can I see amounts in my currency?", a: "Yes. Pick your currency when you make a request or in Profile. Conversions are a rough guide; you pay the amount shown in your quote." },
    ],
  },
  {
    title: "Shipping and delivery",
    items: [
      { q: "Do you ship to my country?", a: "We ship worldwide, tracked and insured." },
      { q: "Will I pay customs or import duties?", a: "That depends on your country. Any duties are shown before you pay where we can work them out." },
      { q: "How do I follow my order?", a: "Every order has its status and tracking in Orders, and your shopper posts updates in your deal chat." },
    ],
  },
  {
    title: "Shoppers and chats",
    items: [
      { q: "Who are the shoppers?", a: "Independent personal shoppers around the world. Each one is vetted: identity, track record and a test sourcing." },
      { q: "Can I talk to my shopper?", a: "Yes. When you accept a quote, a deal chat opens with that shopper, with the deal pinned at the top." },
      { q: "Why can I only have 3 chats open?", a: "To keep each deal focused. A chat closes and clears when its deal is finished, cancelled or refunded, which frees a space." },
      { q: "Can I rate my shopper?", a: "Yes, once your piece is delivered you can rate them in Orders." },
    ],
  },
  {
    title: "Returns and cancelling",
    items: [
      { q: "Can I cancel?", a: "Before you accept a quote, anytime. After that, it depends on whether the shopper has already bought the piece." },
      { q: "Can I return something I changed my mind about?", a: "Pieces are bought for you, so change-of-mind returns depend on the piece and are agreed in the quote." },
    ],
  },
  {
    title: "Account and privacy",
    items: [
      { q: "Is my information safe?", a: "We only collect what we need to source and deliver your pieces. Your full address is only asked for at checkout." },
      { q: "How do I become a shopper?", a: "Applications open soon. See Become a shopper in the menu." },
    ],
  },
];
