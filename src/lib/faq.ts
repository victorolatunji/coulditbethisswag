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
      { q: "Should I pick a shopper or ask any vetted shopper?", a: "If you pick one shopper, only they see your request, so you get one quote. If you choose Any vetted shopper, your request is posted to all of them and you may get several quotes to compare, then pick the one you prefer." },
      { q: "What's in a quote?", a: "The price of the piece, the shopper's fee and shipping, all shown before you accept." },
      { q: "How long does a quote last?", a: "48 hours. If you don't accept it by then it expires, and the shopper can renew it with a fresh price. When you accept one quote, the other quotes on that request are declined." },
      { q: "Do I need an account to send a request?", a: "Yes. You can browse and fill in a request without one, and what you typed is kept while you sign in or sign up." },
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
      { q: "As a shopper, can I cancel a deal?", a: "Only before it ships, and only if you can't get the piece or it fails authentication. The client gets a full refund. \"Can't get it\" counts on your shopper record; a failed authentication doesn't." },
      { q: "Who are the shoppers?", a: "Independent personal shoppers around the world. Each one is vetted: identity, track record and a test sourcing." },
      { q: "Can I talk to my shopper?", a: "Yes. When you accept a quote, a deal chat opens with that shopper, with the deal pinned at the top." },
      { q: "Why can I only have 3 chats open?", a: "To keep each deal focused. A chat closes when its deal is finished, cancelled or refunded, which frees a space." },
      { q: "Can I rate my shopper?", a: "Yes. When your piece arrives, tap Item arrived in your deal chat. You give a star rating (required) and can add feedback, and that finishes the deal. If the deal finishes by itself after 3 days, no rating is given." },
    ],
  },
  {
    title: "Returns and cancelling",
    items: [
      { q: "Can I cancel?", a: "Before you accept a quote, anytime. After you accept, you can cancel for a full refund until your shopper starts sourcing. Once sourcing starts, you can ask to cancel and your shopper decides. Once a piece has shipped, nobody can cancel." },
      { q: "How does a cancel request work?", a: "Once sourcing starts, you can ask to cancel once per stage. The deal is paused until your shopper answers. They have 24 hours, or it cancels automatically with a full refund. You can withdraw your request while it's waiting. If they decline, they must give a reason, and you can ask our team to review it once." },
      { q: "What if my shopper can't get the piece?", a: "They end the deal and you get a full refund. The same happens if the piece fails authentication." },
      { q: "Something's wrong with my delivery. What now?", a: "Open your deal chat and tap Report a problem. Lost in shipping: full refund once tracking confirms it. Fake: full refund once it's sent back. Not as described: full refund if you send it back, or a part refund if you keep it. Changed your mind after it shipped: no refund. Our team reviews every report, and the shopper isn't paid until we decide." },
      { q: "What happens after my piece is delivered?", a: "Check it, then tap Item arrived in your deal chat, rate your shopper, and the deal finishes. That pays your shopper and closes the chat. If you forget, the deal finishes by itself 3 days after delivery, unless you've reported a problem." },
      { q: "Can I return something I changed my mind about?", a: "Not once it has shipped. Pieces are bought for you, so shipped deals are final unless something is wrong with the piece." },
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
