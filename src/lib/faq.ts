// Frequently asked questions, grouped: one set for clients (/faq) and one
// for shoppers (/shopper/faq). Each answer matches how the app works today;
// review before launch (fees, timings, policies). Payments aren't live yet.

export type Faq = { q: string; a: string };
export type FaqGroup = { title: string; items: Faq[] };

export const FAQ: FaqGroup[] = [
  {
    title: "Requests and quotes",
    items: [
      { q: "Does it cost anything to ask?", a: "No. Sending a request is free." },
      { q: "Why don't I see prices?", a: "Rare and sourced pieces change price all the time, so a shopper quotes you the real price at that moment." },
      { q: "How fast will I get a quote?", a: "Usually within a day. Very rare pieces can take longer." },
      { q: "Can I ask for something that isn't on the app?", a: "Yes, that's what we're for. Send a photo, a link or a description and a shopper will look for it." },
      { q: "Can I request a piece I see on the app?", a: "Yes. Tap Request this on the piece. The form fills in for you, and you can change anything before you send." },
      { q: "I left the request form. Is my request lost?", a: "No. What you typed is saved on your phone for 24 hours. Tap Clear to start again." },
      { q: "Should I pick a shopper or send it to all?", a: "Pick one and only they see it, so you get one quote. Send it to all shoppers and you may get several quotes to compare." },
      { q: "What do New and Vetted mean?", a: "Every shopper can quote. Vetted shoppers have proved themselves with finished deals, good ratings and no strikes. New shoppers are still building their record." },
      { q: "What's in a quote?", a: "The price of the piece, the shopper's fee and shipping, all shown before you accept." },
      { q: "How long does a quote last?", a: "48 hours. After that it expires, and the shopper can renew it with a fresh price. When you accept one quote, the others on that request are declined." },
      { q: "How many deals can I have open?", a: "Up to 5 at a time. A space frees up when a deal finishes or is cancelled." },
      { q: "Do I need an account to send a request?", a: "Yes. You can browse and fill in a request first, and what you typed is kept while you sign in." },
      { q: "Why does my city show as Toronto, CA?", a: "Locations are just the city and the country code. Your full address is only asked for at checkout." },
    ],
  },
  {
    title: "Heat Chart",
    items: [
      { q: "How does the Heat Chart work?", a: "It ranks the pieces people want most, from views, saves and requests in the last 7 days. You count once a day for each piece, however often you open it. New ranks come out every Monday. Pieces marked Our pick are placed by our team." },
      { q: "What do the arrows and LW, Peak and Wks mean?", a: "Green is up since last week, red is down and grey is the same place. LW is last week's place, Peak is its best weekly place, and Wks is how many weeks it has been on the chart. Each week counts as one place, the latest one, so moves within a week don't count towards Peak. NEW means its first week." },
    ],
  },
  {
    title: "Authenticity",
    items: [
      { q: "How do you know a piece is real?", a: "Your shopper checks the actual piece against known details for that brand and release before it ships." },
      { q: "What if it turns out to be fake?", a: "Report it in your deal chat. If a piece isn't authentic, you get a full refund once it's sent back." },
    ],
  },
  {
    title: "Paying",
    items: [
      { q: "When do I pay?", a: "Payments are being added now. Once they're live, you pay when you accept a quote, and the money is held until your piece is delivered." },
      { q: "Can I see amounts in my currency?", a: "Yes. Pick your currency when you make a request or in Profile. Conversions are a rough guide; the amount in your quote is what counts." },
    ],
  },
  {
    title: "Shipping and delivery",
    items: [
      { q: "Do you ship to my country?", a: "We ship worldwide, with tracking." },
      { q: "Will I pay customs or import duties?", a: "That depends on your country." },
      { q: "How do I follow my order?", a: "Every order shows its stage in Orders, and your shopper posts updates in your deal chat." },
    ],
  },
  {
    title: "Deal chats",
    items: [
      { q: "Can I talk to my shopper?", a: "Yes. When you accept a quote, a deal chat opens with that shopper, with the deal pinned at the top." },
      { q: "Why are some words in my chat hidden?", a: "Phone numbers, emails, links and social handles are hidden as •••. Keeping talk and payment in the app is what protects you if something goes wrong." },
      { q: "What happens to the chat when a deal ends?", a: "It stays as view only. You can read the whole chat any time from Orders, History, but nobody can send new messages." },
      { q: "Can I rate my shopper?", a: "Yes. When your piece arrives, tap Item arrived in your deal chat, give a star rating and it finishes the deal. If it finishes by itself after 3 days, no rating is given." },
      { q: "What are the red numbers?", a: "Things waiting for you: new quotes, new messages and deal updates. To get notified on your phone, add the app to your home screen and switch on Alerts in Profile." },
    ],
  },
  {
    title: "Returns and cancelling",
    items: [
      { q: "Can I cancel?", a: "Before you accept a quote, any time. After you accept, you can cancel until your shopper starts sourcing. Once sourcing starts, you can ask to cancel and your shopper decides. Once a piece has shipped, nobody can cancel." },
      { q: "How does a cancel request work?", a: "Once sourcing starts, you can ask to cancel once per stage. The deal pauses until your shopper answers. They have 24 hours, or it cancels by itself. If they decline, they give a reason, and you can ask our team to review it once." },
      { q: "What if my shopper can't get the piece?", a: "They end the deal and you get a full refund. The same happens if it fails authentication." },
      { q: "Something's wrong with my delivery. What now?", a: "Open your deal chat and tap Report a problem. Lost in shipping: full refund once tracking confirms it. Fake: full refund once it's sent back. Not as described: full refund if you send it back, or a part refund if you keep it. Changed your mind after it shipped: no refund. Our team reviews every report." },
      { q: "What happens after my piece is delivered?", a: "Check it, then tap Item arrived in your deal chat and rate your shopper. If you forget, the deal finishes by itself 3 days after delivery, unless you've reported a problem." },
    ],
  },
  {
    title: "Account",
    items: [
      { q: "Is my information safe?", a: "We only collect what we need to source and deliver your pieces. Your full address is only asked for at checkout." },
      { q: "How do I become a shopper?", a: "See Become a shopper in the menu." },
    ],
  },
];

export const SHOPPER_FAQ: FaqGroup[] = [
  {
    title: "Your account",
    items: [
      { q: "Can I be a client and a shopper?", a: "Yes, with the same email. The main app only shows your own requests and deals as a client. The shopper side only shows deals where you're the shopper. Signing out of one signs you out of both." },
      { q: "Why don't I see myself in the shopper lists?", a: "When you're signed in, the main app treats you as a client, so your own shopper card is hidden from you. Clients still see it." },
      { q: "How do I choose my username?", a: "The first time you open the shopper side, you pick it. It's your profile link, so it has to be unique: 3 to 30 letters, numbers or _. You choose it once." },
      { q: "Why can't I change Shopping since?", a: "It's set by itself to the year you became a shopper." },
      { q: "Why does my city show as Toronto, CA?", a: "Locations are just the city and the country code, so they look the same everywhere." },
    ],
  },
  {
    title: "Worlds and requests",
    items: [
      { q: "Why can't I pick more than 3 worlds?", a: "New shoppers pick up to 3, so you build your record where you're strongest. Once you're vetted you can pick up to 9." },
      { q: "Can I change my worlds?", a: "Yes, any time. At your limit, drop one first, then pick another." },
      { q: "Which requests do I see?", a: "Requests sent to you, and requests sent to all shoppers. All of them count in your red number. Ones in your worlds come first. The rest are under Other worlds, and you can quote on those too." },
      { q: "Why can't I quote on my own request?", a: "Your own requests never show on the shopper side. You can't quote yourself." },
    ],
  },
  {
    title: "Quotes and deals",
    items: [
      { q: "How long does a quote last?", a: "48 hours. Changing the price restarts the 48 hours. If it expires, tap Renew to send it again with a fresh price." },
      { q: "How many deals can I have open?", a: "New shoppers up to 10 at a time, vetted shoppers up to 20." },
      { q: "Why is there no View button on some quotes?", a: "Declined and withdrawn quotes have nothing left to open, so they just show their status. Accepted ones open the deal chat." },
      { q: "Can I cancel a deal?", a: "Only before it ships, and only if you can't get the piece or it fails authentication. The client gets a full refund. Can't get it counts on your record; a failed authentication doesn't." },
      { q: "What happens to the chat when a deal ends?", a: "It stays as view only. Open it any time from Past deals, but nobody can send new messages." },
    ],
  },
  {
    title: "Chat rules and strikes",
    items: [
      { q: "Why are some words in my chat hidden?", a: "Phone numbers, emails, links and social handles are hidden as •••. Talk of paying or meeting outside the app is flagged for our team." },
      { q: "What are strikes?", a: "Our team can give a strike for breaking the chat rules. 2 strikes pause your quoting, 3 suspend your account. You can appeal each strike once." },
    ],
  },
  {
    title: "Getting vetted",
    items: [
      { q: "How do I get vetted?", a: "Fill in the checklist on your Profile: a photo, a bio, 2+ worlds, 3+ photos of pieces you've sourced, 3+ finished deals, a 4.5★ rating or more and no strikes. Then apply, and our team reviews it." },
      { q: "What does vetted give me?", a: "The Vetted badge, up to 9 worlds and up to 20 open deals." },
      { q: "How big can my sourced photos be?", a: "Pick any photo. It's made smaller on your phone before it uploads, so it loads fast. Tap a photo on your profile to see it bigger." },
    ],
  },
  {
    title: "Getting paid",
    items: [
      { q: "When do I get paid?", a: "Payments are being added now. Once they're live, you're paid when the deal finishes, after the client confirms the piece arrived or 3 days after delivery." },
    ],
  },
];
