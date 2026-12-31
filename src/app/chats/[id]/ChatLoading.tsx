import Link from "next/link";

// The chat's own layout, shown the moment you tap a deal while its messages
// load: the back button already works, and the deal, the messages and the
// send box each have their place, so nothing jumps when they arrive.
// (The sizes match ChatRoom. It has no menu bars, because those need the
// page's address, which isn't known yet when this is built.)
export function ChatLoading({ side, to }: { side: "client" | "shopper"; to?: string }) {
  const shopper = side === "shopper";
  return (
    <div className="fixed inset-0 z-30 flex flex-col bg-bg md:static md:z-auto md:mx-auto md:mt-[57px] md:h-[calc(100dvh-65px)] md:max-w-[720px]">
      <div className="flex-none border-b border-line px-4 pb-3 pt-[calc(14px+var(--safe-top))] md:pt-5">
        <div className="flex items-center gap-3">
          <Link
            href={to ?? (shopper ? "/shopper/deals" : "/orders?tab=orders")}
            aria-label={to ? "Back to Profile" : shopper ? "Back to deals" : "Back to Orders"}
            className="-ml-2 grid size-8 flex-none place-items-center text-[14px] text-heading"
          >
            ‹
          </Link>
          <span className="size-8 flex-none rounded-full bg-white/10" />
          <div className="min-w-0 flex-1">
            <p role="status" className="text-[12px] font-semibold leading-tight text-heading">
              Opening your chat…
            </p>
            <span className="mt-1.5 block h-2.5 w-24 bg-white/10" />
          </div>
        </div>
        <div className="mt-3 h-[52px] bg-card/60" />
      </div>
      <div className="min-h-0 flex-1" />
      <div
        aria-hidden="true"
        className="flex-none border-t border-line px-3 pt-2 md:px-4"
        style={{ paddingBottom: "calc(8px + env(safe-area-inset-bottom, 0px))" }}
      >
        <div className="h-8 border border-line" />
      </div>
    </div>
  );
}
