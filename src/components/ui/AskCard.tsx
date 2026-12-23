import Link from "next/link";

// "Can't find it?": sends people to the request form
export function AskCard({ title = "Can't find it?", text = "Ask a shopper to find it.", href = "/request", className = "" }: { title?: string; text?: string; href?: string; className?: string }) {
  return (
    <Link href={href} className={`flex items-center justify-between border border-line px-3 py-2 text-heading hover:border-heading md:max-w-[460px] ${className}`}>
      <span>
        <b className="block text-[12px]">{title}</b>
        <small className="text-[10px] text-text">{text}</small>
      </span>
      <span className="font-bold text-heading" aria-hidden="true">›</span>
    </Link>
  );
}
