import { QuestionMark } from "@/components/brand/Wordmark";

// Branded loading state: the "?" bobs while we look.
export function LoadingState({ label = "Finding it…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="grid min-h-[60dvh] place-items-center px-6">
      <div className="flex flex-col items-center gap-3">
        <span className="swag-pulse text-icy">
          <QuestionMark size={44} />
        </span>
        <p className="text-[13px] text-text">{label}</p>
      </div>
    </div>
  );
}
