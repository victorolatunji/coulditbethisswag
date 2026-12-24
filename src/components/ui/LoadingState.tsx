import { Logo } from "@/components/brand/Wordmark";

// Branded loading state: the "?" logo bobs while we look.
export function LoadingState({ label = "Finding it…" }: { label?: string }) {
  return (
    <div role="status" aria-live="polite" className="grid min-h-[60dvh] place-items-center px-6">
      <div className="flex flex-col items-center gap-3">
        <span className="swag-pulse">
          <Logo size={48} />
        </span>
        <p className="text-[12px] text-text">{label}</p>
      </div>
    </div>
  );
}
