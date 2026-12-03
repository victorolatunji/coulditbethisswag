import Link from "next/link";
import { QuestionMark } from "@/components/brand/Wordmark";

type Props = {
  title: string;
  body: string;
  actionLabel?: string;
  actionHref?: string;
};

// Branded empty state: a "?" in a ring, short copy, one clear action.
export function EmptyState({ title, body, actionLabel = "Name it", actionHref = "/request" }: Props) {
  return (
    <div className="flex min-h-[60dvh] flex-col items-center justify-center px-8 text-center">
      <span className="grid size-16 place-items-center rounded-full border border-line text-icy">
        <QuestionMark size={28} />
      </span>
      <h2 className="font-display mt-4 text-[20px] leading-tight text-heading">{title}</h2>
      <p className="mt-1.5 max-w-[30ch] text-[13px] text-text">{body}</p>
      {actionHref && (
        <Link
          href={actionHref}
          className="mt-5 inline-flex h-11 items-center rounded-full bg-accent px-6 text-[14px] font-semibold text-accent-text"
        >
          {actionLabel}
        </Link>
      )}
    </div>
  );
}
