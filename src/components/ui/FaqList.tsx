import type { FaqGroup } from "@/lib/faq";

// Grouped questions that open in place. Square cards, like the rest.
export function FaqList({ groups }: { groups: FaqGroup[] }) {
  return groups.map((g) => (
    <section key={g.title} className="pt-6">
      <h2 className="pb-1.5 text-[10px] font-medium uppercase text-text">{g.title}</h2>
      <ul className="space-y-px bg-card-muted/15">
        {g.items.map((f) => (
          <li key={f.q} className="bg-card text-card-text">
            <details className="group">
              <summary className="flex cursor-pointer list-none items-center justify-between gap-3 px-4 py-3 text-[11px] font-semibold [&::-webkit-details-marker]:hidden">
                {f.q}
                <span aria-hidden="true" className="flex-none text-[14px] font-normal text-card-muted transition-transform group-open:rotate-45">
                  +
                </span>
              </summary>
              <p className="px-4 pb-3.5 text-[11px] leading-relaxed text-card-muted">{f.a}</p>
            </details>
          </li>
        ))}
      </ul>
    </section>
  ));
}
