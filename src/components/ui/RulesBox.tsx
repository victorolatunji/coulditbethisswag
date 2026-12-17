import { QuestionMark } from "@/components/brand/Wordmark";

export type Rule = { title: string; text: string };

// The rules card shown before a deal-making step (sending or accepting a
// quote): numbered square markers, one line each, and the tick box.
export function RulesBox({
  title,
  rules,
  agreed,
  onAgree,
}: {
  title: string;
  rules: Rule[];
  agreed: boolean;
  onAgree: (v: boolean) => void;
}) {
  return (
    <div className="border border-card-muted/20 bg-card text-card-text">
      <div className="flex items-center gap-2 border-b border-card-muted/15 px-3.5 py-2.5">
        <span className="grid size-6 flex-none place-items-center rounded-full bg-card-accent text-card-accent-text">
          <QuestionMark size={12} />
        </span>
        <h3 className="text-[11px] font-bold uppercase tracking-wide text-card-heading">{title}</h3>
      </div>
      <ol className="divide-y divide-card-muted/15">
        {rules.map((r, i) => (
          <li key={r.title} className="flex gap-3 px-3.5 py-2.5">
            <span className="grid size-5 flex-none place-items-center bg-card-accent text-[10.5px] font-bold text-card-accent-text">{i + 1}</span>
            <span className="min-w-0">
              <b className="block text-[12.5px] leading-tight text-card-heading">{r.title}</b>
              <small className="block pt-0.5 text-[11.5px] leading-snug text-card-muted">{r.text}</small>
            </span>
          </li>
        ))}
      </ol>
      <label className="flex cursor-pointer items-center gap-2.5 border-t border-card-muted/15 bg-card-muted/5 px-3.5 py-3 text-[12.5px] font-semibold text-card-heading">
        <input type="checkbox" checked={agreed} onChange={(e) => onAgree(e.target.checked)} className="size-4 flex-none accent-[#0A1F5C]" />
        I&apos;ve read the rules and agree
      </label>
    </div>
  );
}

export const SHOPPER_RULES: Rule[] = [
  { title: "“Can't get it” counts on your record", text: "Only quote on pieces you can really source." },
  { title: "No cancelling after Shipped", text: "Once the piece ships, the deal runs to delivery." },
  { title: "Your quote lasts 48 hours", text: "If the client picks another quote, yours is declined." },
];

export const CLIENT_RULES: Rule[] = [
  { title: "Free to cancel until Sourcing", text: "After that, a cancel needs your shopper's agreement." },
  { title: "No cancelling after Shipped", text: "Once the piece ships, the deal runs to delivery." },
  { title: "Problems are reviewed by our team", text: "Report anything wrong from the deal chat, with photos." },
];
