// Frequently asked questions, grouped: one set for clients (/faq) and one
// for shoppers (/shopper/faq). Only what the app doesn't already make obvious.
// Each answer matches how the app works today; review before launch (fees,
// timings, policies). Payments aren't live yet. The team chat's automatic
// answers (support-server.ts) find some of these by their exact question.

export type Faq = { q: string; a: string };
export type FaqGroup = { title: string; items: Faq[] };

export const FAQ: FaqGroup[] = [
  {
    title: "Getting started",
    items: [
      { q: "How do I use CouldItBeThis?", a: "1. Tap Request and tell us the piece you want. 2. Shoppers send you quotes. 3. Accept the one you like, and a deal chat opens with that shopper. 4. Follow each step there: Accepted, Sourcing (getting your piece), Checked, Shipped, Delivered. 5. When it arrives, confirm the delivery and rate your shopper." },
      { q: "Where do I find everything?", a: "Home has pieces to browse. Heat shows what's most wanted this week. Request is where you ask for a piece. Orders holds your requests, quotes and deal chats. Profile holds your wishlist, your details and alerts." },
      { q: "What is a request?", a: "It tells shoppers which piece you want, with your size, budget, shipping speed and city. Tap Request to start one, or open a piece and tap Request this. A photo or link helps. It's free, and you're not buying anything yet." },
      { q: "What is a quote?", a: "A shopper's price to get your piece: the item, their fee and shipping. We tell you when one comes in, and you find it in Orders, under Requests. Compare them if you get more than one, then tap Accept quote. You don't have to accept any." },
      { q: "How does the wishlist work?", a: "Tap the heart on a piece to save it, and tap it again to remove it. Your list is in Profile, where the share icon sends it to friends. Saving a piece doesn't order it. When you're ready, open it and tap Request this." },
      { q: "How do I talk to someone?", a: "To your shopper: in the deal chat, which opens in Orders once you accept a quote. To us: tap Message our team in Profile." },
    ],
  },
  {
    title: "Requests and quotes",
    items: [
      { q: "Why don't I see prices?", a: "Rare pieces change price all the time, so a shopper quotes you the real one: the piece, their fee and shipping. Asking is free." },
      { q: "How fast will I get a quote?", a: "Usually within a day, longer for very rare pieces. A quote lasts 48 hours, then the shopper can renew it." },
      { q: "Should I pick a shopper or send it to all?", a: "Pick one and only they see it. Send it to all and you may get several quotes to compare. If the one you picked can't do it, you can open it to all in Orders." },
      { q: "What do New and Vetted mean?", a: "Vetted shoppers have proved themselves with finished deals, good ratings and no strikes. New shoppers are still building their record. Both can quote." },
      { q: "What can't I ask for?", a: "Fakes and replicas, weapons, drugs, vapes and tobacco, medicine, gift cards, IDs and anything stolen. Stopped by mistake? Change the words or tap Ask our team." },
      { q: "Why is my request in review?", a: "Some words can mean something we don't source, so our team checks it first, usually within 24 hours. Tap Edit in Orders to change the words, or wait for our answer. If it isn't approved, shoppers never see it." },
      { q: "Can I change a request after I send it?", a: "Only while it's in review. After that, cancel it in Orders and send a new one. That's free." },
    ],
  },
  {
    title: "Paying",
    items: [
      { q: "When do I pay?", a: "Payments aren't open yet. Once they are, your card is held when you accept a quote and charged when your shopper starts sourcing. Pieces of CA$1,000 or more are charged when you accept. You see the full total first, with our service fee, in Canadian dollars." },
      { q: "What if the price goes up before my piece is bought?", a: "Your shopper can ask you once for a new price, with the reason and proof. Pay only the difference, with no extra fees, or say no and get a full refund. It can't be more than double the quote. No answer in 3 days cancels the deal with a full refund. Pieces of CA$1,000 or more wait for your answer." },
      { q: "What's the difference between Standard and Express?", a: "It's only the shipping speed. Express arrives faster once your piece is found, and costs more. Finding it takes separate time." },
      { q: "Why do luxury pieces take longer?", a: "Pieces of CA$1,000 or more often have waitlists and extra checks. Sourcing starts once your payment is confirmed, and your shopper sends an update every week." },
    ],
  },
  {
    title: "Cancelling and refunds",
    items: [
      { q: "Can I cancel?", a: "Before sourcing starts, any time. After that, you can ask once per stage, and the deal pauses. Your shopper has 24 hours to answer. With no answer, it cancels by itself, or our team decides if the piece is already bought. If they say no, you can ask our team to review it once. For pieces of CA$1,000 or more, our team decides. If you change your mind after your card is charged, you get your money back, minus the card fee. If nothing moved for 3 days, or your shopper never answered, you get all of it back. Once your shopper has sent the piece, nobody can cancel." },
      { q: "What if my shopper can't get the piece?", a: "You get a full refund. The same goes if it doesn't pass their check, or if they don't start within 3 days. For pieces of CA$1,000 or more, our team steps in if they don't start." },
      { q: "Something's wrong with my delivery. What now?", a: "Open your deal chat and tap Report a problem. That puts the deal on hold and opens a case, with its own chat with our team. We answer within 24 hours, then at least every 2 days. If the piece has to come back, we send you a paid label. Lost in shipping: full refund once tracking confirms it. Fake: full refund once it's sent back. Not as described: full refund if you send it back, or a part refund if you keep it. Changed your mind after it shipped: no refund. Don't agree with a no or a part refund? You can reopen the case once, within 48 hours. Find your cases in Profile." },
    ],
  },
  {
    title: "Checks and delivery",
    items: [
      { q: "How do you know a piece is real?", a: "Your shopper checks the actual piece against known details for that brand and release before it ships. If it still turns out to be fake, you get a full refund once it's sent back." },
      { q: "How do I follow my order?", a: "Each step shows in Orders and in your deal chat. When it ships, you get the courier and tracking number there and by email." },
      { q: "Do you deliver to my country?", a: "Yes, to nearly anywhere in the world, with tracking. Once payments open, everyone pays in Canadian dollars, and your bank converts it to your currency." },
      { q: "Will I pay customs or import duties?", a: "That depends on your country." },
      { q: "Who sees my address?", a: "Only our team, until your piece is ready to ship. Then your shopper sees it so they can send it. Once it's delivered, they only see your city." },
      { q: "What happens after my piece is delivered?", a: "Check it, then tap 'Confirm delivery and rate shopper' in your deal chat, or 'Has it arrived? Confirm delivery' if it still says Shipped. You need to pick a rating to finish. We remind you by alert and email. Once payments are open, that's also when your shopper gets paid. If you forget, the deal finishes by itself after 3 days (7 for pieces of CA$1,000 or more), unless you've reported a problem." },
      { q: "What happens to the chat when a deal ends?", a: "You can still read it in Orders, under History, but nobody can send new messages." },
    ],
  },
  {
    title: "Good to know",
    items: [
      { q: "How does the Heat Chart work?", a: "It ranks pieces by views, saves and requests over the last 7 days, new every Monday. LW is last week's place, Peak is the best place so far, and Wks is how many weeks it's been on the chart. Pieces marked Our pick are placed by our team." },
      { q: "Why are some words hidden?", a: "Phone numbers, emails and social handles show as •••, in requests and chats. Keeping talk and payment in the app is what protects you if something goes wrong." },
      { q: "How do I get alerts on my phone?", a: "Add the app to your home screen, then switch on Alerts in Profile." },
      { q: "What are strikes?", a: "Our team gives one for things like false reports, abuse, paying outside the app or asking for banned items again and again. 2 strikes pause new requests for 30 days, 3 suspend your account. Clear fraud suspends it at once. You can appeal each strike once in Profile, and one drops off after 6 months with no new ones. You can always finish your open deals." },
    ],
  },
];

export const SHOPPER_FAQ: FaqGroup[] = [
  {
    title: "Getting started",
    items: [
      { q: "How does a deal work?", a: "1. Send a quote on a request. 2. The client accepts, and a deal chat opens. 3. Tell us who pays the store: you, or CouldItBeThis. 4. Get the piece, check it and send your receipt. 5. Once our team approves it, ship the piece and add the tracking. 6. The client confirms it arrived, and you get your fee. The deal chat always shows your next step." },
      { q: "Where do I find everything?", a: "Home is a quick look at your newest requests, quotes and deals. Requests lists every piece you can quote on. Quotes holds the ones you've sent. Deals holds your deal chats. Profile holds your worlds, bank details, strikes and alerts." },
      { q: "How do I send a quote?", a: "Open a request and check the piece, size and city. Add the item price and your fee, then pick the size of the packed box and check the shipping price. Agree to the rules and tap Send quote. The client has 48 hours to accept. Until then, you can change it or withdraw it in Quotes." },
      { q: "How do I price shipping?", a: "Pick the box size and the app fills in an estimate. Your client picked Standard or Express, so use that speed. Change the price to match your real shipping cost. If you pay for shipping yourself, we pay you back up to your quote, so don't quote too low. If we buy the label and you went lower than our estimate, the difference comes off your pay. What isn't spent goes back to your client." },
      { q: "How do I contact the team?", a: "Tap Message our team in your Profile. For a problem on one deal, open its deal chat." },
    ],
  },
  {
    title: "Requests and quotes",
    items: [
      { q: "Which requests do I see?", a: "Requests sent to you, and requests sent to all shoppers. Ones in your worlds come first, and you can quote on the rest too. Withdrew a quote? The request stays, so you can quote again or tap the x to remove it. Your own requests as a client never show here." },
      { q: "What if a request isn't allowed?", a: "Open it and tap Not allowed? at the bottom, and our team takes a look. We don't source fakes and replicas, weapons, drugs, vapes and tobacco, medicine, gift cards, IDs or anything stolen. A risky word on clothes, art or merch, like a Top Gun jacket, is fine." },
      { q: "How much can I charge?", a: "Up to 15% of the item price (shipping doesn't count), or a small fixed amount on cheaper pieces. The quote form shows your limit as you type." },
      { q: "What if I pay more or less than I quoted?", a: "If it costs more, you cover the difference. If it costs less, the difference goes back to your client. A gap of more than 5% needs a reason on the receipt form." },
      { q: "What if the price goes up before I buy?", a: "Tap Ask for a new price in the deal chat before you buy, with proof your client can see. You can ask once per deal, up to double your quote. If the client says yes, a small amount comes off your fee, more for a bigger increase (about CA$3 on CA$100). You see it as Price change before you send, and our team sees how often you raise prices. So check the price before you quote. If the client says no, the deal is cancelled and it doesn't count against you. If you buy without asking, you cover the extra." },
    ],
  },
  {
    title: "Receipts and shipping",
    items: [
      { q: "What counts as a receipt?", a: "From a store: a photo of the receipt, taken live in the app. Online: a screenshot or PDF of the order confirmation, plus a live photo of the piece. From a private seller: a screenshot of your payment, plus a live photo of the piece. Cover any card numbers." },
      { q: "What happens after I send my receipt?", a: "Our team checks it. Once it's approved, you see your client's address and can ship. If something isn't clear, we ask for another one. Your client never sees your receipt." },
      { q: "What do I need when I ship?", a: "The courier and the tracking number. If you bought the piece yourself, add what shipping cost and the shipping receipt too. It must show the shipping cost, tracking number and shipping company. Our team checks it first, then the deal shows as Shipped and your client gets the tracking. If CouldItBeThis paid, you don't need one." },
      { q: "What happens when CouldItBeThis pays the store?", a: "Tell us the store, who to call or a link, and the price. Once we've paid, get the piece, check it and send the receipt. After it's approved, tell us the parcel's size, weight and where it ships from, and we send you a paid shipping label to print. If the label costs more than you quoted, we cover it, unless you quoted less than our estimate. Then the part up to the estimate comes off your pay." },
      { q: "What if the shop can't take a payment from CouldItBeThis?", a: "Find the piece at another shop for up to the same price, or buy it yourself and we pay you back once we've approved your item and shipping receipts. Can't do either? End the deal: the client gets a full refund, and it doesn't count against you." },
    ],
  },
  {
    title: "Deals and pay",
    items: [
      { q: "When do I get paid?", a: "Payments aren't open yet. Once they are, your fee comes when the client confirms the piece arrived, or by itself 3 days after delivery (7 for pieces of CA$1,000 or more). We remind them to confirm. If you bought the piece, you get its price back sooner: once we've approved your item and shipping receipts." },
      { q: "How long do I have?", a: "3 days to start sourcing, or the deal is cancelled by itself. After that, keep your client posted: if a deal doesn't move for 7 days, our team takes a look. For pieces of CA$1,000 or more, wait for the payment to be confirmed, then send your client an update every week." },
      { q: "Can I cancel a deal?", a: "Only before it ships, and only if you can't get the piece or it doesn't pass your check. The client gets a full refund. Can't get it counts on your record; a piece that doesn't pass your check doesn't." },
      { q: "What if the client reports a problem?", a: "The deal goes on hold and you get a case, with its own chat with our team. You see the reason and the photos; tell us your side there. We answer within 24 hours, then decide. Pay you're still waiting for goes out 48 hours after the decision, because the client can reopen the case until then. Selling a fake on purpose or never shipping it suspends your account, and you owe the item price back. Find your cases in Profile." },
      { q: "Am I protected if a client makes a claim?", a: "A report doesn't mean an automatic refund. Our team hears your side and checks the photos before we decide. Once you've been paid back for the piece, a part refund never touches that money: at most it takes your unpaid fee, and we cover the rest. For a full refund you keep the item price too, but not your fee. If you haven't been paid back yet, a refund can come out of the money on hold, so send clear receipts early. This doesn't cover fraud." },
    ],
  },
  {
    title: "Your account",
    items: [
      { q: "How do I get vetted?", a: "Fill in the checklist on your Profile: a photo, a bio, 2+ worlds, 3+ photos of pieces you've sourced, 3+ finished deals, a 4.5★ rating or more and no strikes. Then apply. You get the Vetted badge, up to 9 worlds instead of 3, and up to 20 open deals instead of 10." },
      { q: "Can I be a client and a shopper?", a: "Yes, with the same email. The two sides stay separate, but signing out of one signs you out of both." },
      { q: "How do I get alerts on my phone?", a: "Add the app to your home screen, then switch on Alerts in Profile." },
      { q: "Why are some words hidden?", a: "Phone numbers, emails and social handles show as •••. Talk of paying or meeting outside the app is flagged for our team." },
      { q: "What are strikes?", a: "Our team can give one for breaking the rules or sending a false receipt. 2 strikes pause your quoting for 30 days, 3 suspend your account and withdraw your waiting quotes. Clear fraud, like a fake receipt, suspends it at once. You can appeal each strike once, and one drops off after 6 months with no new ones. With 2 strikes, you can still finish your open deals. If you're suspended, they're on hold until our team decides, and carry on if the suspension is lifted. Suspension also takes away your Vetted badge. It comes back if the strike is removed; otherwise, you apply again." },
    ],
  },
];

// The short list on Become a shopper (/shopper/apply)
export const APPLY_FAQ: FaqGroup[] = [
  {
    title: "Good to know",
    items: [
      { q: "Who can apply?", a: "Anyone 18 or older, in a country where we can pay shoppers. The form tells you if yours isn't open yet." },
      { q: "Do clients see my full name?", a: "No. They see the name you pick. A first name or nickname is fine." },
      { q: "What can I charge?", a: "Up to 15% of the item price, or a small fixed amount on cheaper pieces." },
      { q: "Do I need receipts?", a: "Yes, for every piece. Only our team sees them, never your client." },
    ],
  },
];
