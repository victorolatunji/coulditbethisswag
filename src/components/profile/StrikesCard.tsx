import { LocalTime } from "@/components/ui/LocalTime";
import { getMyStrikes, type MyStrike, type StrikeSide } from "@/lib/strikes";
import { AppealForm } from "./AppealForm";

const WHAT: Record<StrikeSide, string> = { client: "New requests", shopper: "Quoting" };

// Your strikes, with an appeal each. Nothing at all if you have none.
// It's placed twice on Profile: at the `top`, as a warning, while a strike
// still needs you (the same ones as the red number), and further down after.
export async function StrikesCard({ side, top = false, className = "" }: { side: StrikeSide; top?: boolean; className?: string }) {
  const s = await getMyStrikes(side);
  if (!s || (!s.list.length && !s.suspended && !s.pausedUntil)) return null;
  const active = s.list.filter((k) => k.status === "active");
  const past = s.list.filter((k) => k.status !== "active");
  const warn = active.some((k) => k.appeal !== "kept");
  if (warn !== top) return null;
  return (
    <section className={`bg-card p-4 text-card-text ${warn ? "border-2 border-card-down" : ""} ${className}`}>
      <h2 className="flex items-center gap-1.5 text-[12px] font-semibold text-card-heading">
        {warn && (
          <svg viewBox="0 0 16 16" className="size-4 flex-none text-card-down" aria-hidden="true">
            <path d="M8 1 15.5 14.5H.5z" fill="currentColor" />
            <path d="M7.2 5.5h1.6l-.3 5h-1zM7.2 11.4h1.6V13H7.2z" fill="var(--card)" />
          </svg>
        )}
        Strikes: {Math.min(s.count, 3)}/3
      </h2>
      {(s.suspended || s.pausedUntil) && (
        <p className="pt-0.5 text-[11px] font-semibold text-card-down">
          {s.suspended ? (
            <>Your account is suspended. {side === "shopper" ? "Your open deals are on hold." : "You can still finish open deals."}</>
          ) : (
            <>
              {WHAT[side]} paused until <LocalTime iso={s.pausedUntil!} look="day" />.
            </>
          )}
        </p>
      )}
      {active.length > 0 && (
        <ul className="mt-2 space-y-3">
          {active.map((k) => (
            <Strike key={k.id} k={k} />
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <details className="group mt-2.5">
          <summary className="flex h-7 w-fit cursor-pointer list-none items-center gap-1.5 border border-card-accent px-3 text-[11px] font-semibold text-card-heading">
            Past strikes ({past.length})
            <span aria-hidden="true" className="group-open:rotate-90">›</span>
          </summary>
          <ul className="mt-2 space-y-3 opacity-70">
            {past.map((k) => (
              <Strike key={k.id} k={k} />
            ))}
          </ul>
        </details>
      )}
    </section>
  );
}

function Strike({ k }: { k: MyStrike }) {
  const note = k.status === "removed" ? "Strike removed." : k.status === "expired" ? "Dropped off." : k.appeal === "open" ? "Appeal sent. We'll let you know." : k.appeal === "kept" ? "Appeal rejected." : null;
  return (
    <li className="border-l-2 border-card-down pl-2.5">
      <p className="text-[11px] [overflow-wrap:anywhere]">&ldquo;{k.reason}&rdquo;</p>
      {note ? <p className="pt-1 text-[11px] text-card-muted">{note}</p> : <AppealForm id={k.id} />}
    </li>
  );
}
