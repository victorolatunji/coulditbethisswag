import { LocalTime } from "@/components/ui/LocalTime";
import { getMyStrikes, type StrikeSide } from "@/lib/strikes";
import { AppealForm } from "./AppealForm";

const WHAT: Record<StrikeSide, string> = { client: "New requests", shopper: "Quoting" };

// Your strikes, with an appeal each. Nothing at all if you have none.
export async function StrikesCard({ side, className = "" }: { side: StrikeSide; className?: string }) {
  const s = await getMyStrikes(side);
  if (!s || (!s.list.length && !s.suspended && !s.pausedUntil)) return null;
  const canAppeal = s.list.some((k) => k.status === "active" && !k.appeal);
  return (
    <section className={`bg-card p-4 text-card-text ${className}`}>
      <h2 className="text-[12px] font-semibold text-card-heading">Strikes: {Math.min(s.count, 3)}/3</h2>
      {(s.suspended || s.pausedUntil) && (
        <p className="pt-0.5 text-[11px] font-semibold text-card-down">
          {s.suspended ? (
            "Your account is suspended. You can still finish open deals."
          ) : (
            <>
              {WHAT[side]} paused until <LocalTime iso={s.pausedUntil!} look="day" />.
            </>
          )}
          {canAppeal && " You can appeal."}
        </p>
      )}
      <ul className="mt-2 space-y-3">
        {s.list.map((k) => (
          <li key={k.id} className="border-l-2 border-card-down pl-2.5">
            <p className="text-[11px] [overflow-wrap:anywhere]">&ldquo;{k.reason}&rdquo;</p>
            {k.status === "removed" ? (
              <p className="pt-1 text-[11px] text-card-muted">Strike removed.</p>
            ) : k.status === "expired" ? (
              <p className="pt-1 text-[11px] text-card-muted">Dropped off after 6 clean months.</p>
            ) : k.appeal === "open" ? (
              <p className="pt-1 text-[11px] text-card-muted">Appeal sent.</p>
            ) : k.appeal === "kept" ? (
              <p className="pt-1 text-[11px] text-card-muted">Appeal declined.</p>
            ) : (
              <AppealForm id={k.id} />
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}
