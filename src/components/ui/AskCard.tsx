import Link from "next/link";

// "Can't find it?": sends people to the request form
export function AskCard({ title = "Can't find it?", text = "Ask a shopper to find it.", href = "/request", className = "" }: { title?: string; text?: string; href?: string; className?: string }) {
  return (
    <Link href={href} className={`flex items-center justify-between bg-card p-3 text-card-text md:max-w-[460px] ${className}`}>
      <span>
        <b className="block text-[12.5px]">{title}</b>
        <small className="text-[11px] text-card-muted">{text}</small>
      </span>
      <span className="font-bold text-card-heading" aria-hidden="true">›</span>
    </Link>
  );
}
