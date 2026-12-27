import { QuestionMark } from "@/components/brand/Wordmark";

export type Rule = { title: string; text: string; strong?: boolean }; // strong: stands out from the rest

// The rules card shown before a deal-making step (sending or accepting a
// quote): numbered square markers, one line each, and the tick box.
export function RulesBox({
  title,
  rules,
  agreed,
  onAgree,
  on = "card",
}: {
  title: string;
  rules: Rule[];
  agreed: boolean;
  onAgree: (v: boolean) => void;
  on?: "card" | "page"; // inside a white pop-up, or straight on the cobalt page
}) {
  if (on === "page")
    return (
      <div className="border border-line text-heading">
        <h3 className="border-b border-line px-2.5 py-1.5 text-[10px] font-bold uppercase tracking-wide">{title}</h3>
        <ol className="divide-y divide-line">
          {rules.map((r, i) => (
            <li key={r.title} className={`flex gap-2.5 px-2.5 py-1.5 ${r.strong ? "bg-accent/15" : ""}`}>
              <span className="flex-none text-[11px] font-semibold leading-tight text-text">{i + 1}</span>
              <span className="min-w-0">
                <b className="block text-[11px] font-semibold leading-tight">{r.title}</b>
                <small className="block pt-0.5 text-[10px] leading-snug text-text">{r.text}</small>
              </span>
            </li>
          ))}
        </ol>
        <label className="flex cursor-pointer items-center gap-2 border-t border-line px-2.5 py-2 text-[11px] font-semibold">
          <input type="checkbox" checked={agreed} onChange={(e) => onAgree(e.target.checked)} className="size-3.5 flex-none accent-white" />
          I&apos;ve read the rules and agree
        </label>
      </div>
    );
  return (
    <div className="border border-card-muted/20 bg-card text-card-text">
      <div className="flex items-center gap-2 border-b border-card-muted/15 px-3.5 py-2.5">
        <span className="grid size-6 flex-none place-items-center rounded-full bg-card-accent text-card-accent-text">
          <QuestionMark size={12} />
        </span>
        <h3 className="text-[10px] font-bold uppercase tracking-wide text-card-heading">{title}</h3>
      </div>
      <ol className="divide-y divide-card-muted/15">
        {rules.map((r, i) => (
          <li key={r.title} className="flex gap-3 px-3.5 py-2.5">
            <span className="grid size-5 flex-none place-items-center bg-card-accent text-[10px] font-bold text-card-accent-text">{i + 1}</span>
            <span className="min-w-0">
              <b className="block text-[11px] leading-tight text-card-heading">{r.title}</b>
              <small className="block pt-0.5 text-[11px] leading-snug text-card-muted">{r.text}</small>
            </span>
          </li>
        ))}
      </ol>
      <label className="flex cursor-pointer items-center gap-2.5 border-t border-card-muted/15 bg-card-muted/5 px-3.5 py-3 text-[11px] font-semibold text-card-heading">
        <input type="checkbox" checked={agreed} onChange={(e) => onAgree(e.target.checked)} className="size-4 flex-none accent-[#0A1F5C]" />
        I&apos;ve read the rules and agree
      </label>
    </div>
  );
}

export const SHOPPER_RULES: Rule[] = [
  {
    title: "Keep your receipt",
    text: "After you buy, send it to our team. Your client never sees it. Fake receipts get a strike.",
    strong: true,
  },
  { title: "“Can't get it” counts on your record", text: "Only quote on pieces you can really source." },
  { title: "No cancelling after Shipped", text: "Once the piece ships, the deal runs to delivery." },
  { title: "Your quote lasts 48 hours", text: "If the client picks another quote, yours is declined." },
  { title: "Your fee: up to 15% of the item", text: "Or a small fixed amount on cheaper pieces." },
];

export const CLIENT_RULES: Rule[] = [
  { title: "Free to cancel until Sourcing", text: "After that, a cancel needs your shopper's agreement." },
  { title: "No cancelling after Shipped", text: "Once the piece ships, the deal runs to delivery." },
  { title: "Problems are reviewed by our team", text: "Report anything wrong from the deal chat, with photos." },
];

const CANT_GET: Rule = { title: "Shopper can't get it?", text: "You'll get all of it back." };

// the same rules when the client pays at Accept: what happens to the money first
export const payRules = (luxury: boolean): Rule[] =>
  luxury
    ? [
        { title: "Luxury pieces take longer", text: "You're charged now. Sourcing starts once the payment is confirmed, about a week." },
        { title: "Changed your mind before it ships?", text: "You'll get your money back, minus the card fee. Once Sourcing starts, your shopper has to agree." },
        CANT_GET,
        ...CLIENT_RULES.slice(1),
      ]
    : [
        { title: "Your card is only held now", text: "It's charged when your shopper starts sourcing. Until then, cancelling is free." },
        { title: "Changed your mind after Sourcing starts?", text: "You'll get your money back, minus the card fee. Your shopper has to agree." },
        CANT_GET,
        ...CLIENT_RULES.slice(1),
      ];
