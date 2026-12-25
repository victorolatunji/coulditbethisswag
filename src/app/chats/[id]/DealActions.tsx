"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";
import {
  ANSWER_HOURS,
  CLIENT_CANCEL_REASONS,
  DECLINE_REASONS,
  END_LABELS,
  SHOPPER_CANCEL_REASONS,
  timeLeft,
  type DealChat,
} from "@/lib/chats";
import { createClient } from "@/lib/supabase/client";
import { TeamChat } from "@/components/support/TeamChat";
import { ReasonSheet, type Result, type Sheet } from "./ReasonSheet";

// a clearly-a-button outline button, full width, in its own padded strip
const outline =
  "h-8 w-full border border-card-accent text-[12px] font-semibold text-card-heading disabled:opacity-60";
const line = "border-t border-card-muted/15 px-3 py-2 text-[11px]";

// Everything about ending a deal early, under the pinned deal, and Report a
// problem, which opens the chat with our team. Which options show depends on
// who you are and the stage; nobody can cancel once a deal has shipped. Each
// cancel opens a box that says exactly what happens and asks for a reason
// before anything is done.
export function DealActions({ chat }: { chat: DealChat }) {
  const router = useRouter();
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [help, setHelp] = useState(false); // the pop-up chat with our team

  const shipped = chat.stage >= 3;
  const isClient = chat.myRole === "client";
  // a client's problem after shipping is the main thing here; any other time
  // it's a small link, so it doesn't crowd the deal
  const canReport = chat.status === "active" && shipped && isClient && !chat.report;
  const team = (
    <>
      <div className="border-t border-card-muted/15 p-2 text-center">
        <button
          type="button"
          onClick={() => setHelp(true)}
          className={canReport ? outline : "h-7 px-3 text-[11px] font-semibold text-card-muted underline underline-offset-2"}
        >
          Report a problem
        </button>
      </div>
      {help && <TeamChat side={chat.myRole} deal={chat.id} onClose={() => setHelp(false)} />}
    </>
  );
  if (chat.status !== "active") return team;

  const supabase = createClient();
  const waiting = !!chat.cancelRequest;
  const reviewing = chat.review === "waiting";
  const left = chat.cancelRequestedAt ? timeLeft(chat.cancelRequestedAt, ANSWER_HOURS) : "";

  // a one-tap action with a plain confirm first
  async function act(question: string, run: () => Result) {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError("");
    const { error } = await run();
    setBusy(false);
    if (error) setError(error.message);
    else router.refresh();
  }

  // the main option for this person right now
  let open: Sheet | null = null;
  let openLabel = "";
  if (!shipped && isClient && chat.stage === 0) {
    openLabel = "Cancel deal";
    open = {
      title: "Cancel this deal?",
      intro:
        chat.payState === "held"
          ? "Ends the deal now. Your card isn't charged."
          : chat.luxury
            ? "Ends the deal now. You get your money back, minus the card fee."
            : "Ends the deal now. Full refund.",
      choices: CLIENT_CANCEL_REASONS,
      confirm: "Cancel deal",
      run: (reason) => supabase.rpc("cancel_deal", { p_deal: chat.id, p_reason: reason }),
    };
  } else if (!shipped && isClient && !waiting && !reviewing && !chat.requestedThisStage) {
    openLabel = "Request cancel";
    open = {
      title: "Ask to cancel?",
      intro: `Your shopper has ${ANSWER_HOURS} hours to answer. No answer means a full refund. Once per stage.`,
      choices: CLIENT_CANCEL_REASONS,
      confirm: "Send request",
      run: (reason) => supabase.rpc("request_cancel", { p_deal: chat.id, p_reason: reason }),
    };
  } else if (!shipped && !isClient && !waiting && !reviewing) {
    openLabel = "Can't complete this deal";
    open = {
      title: "End this deal?",
      intro: "The deal ends. The client gets a full refund.",
      choices: SHOPPER_CANCEL_REASONS,
      confirm: "End deal",
      run: (reason) => supabase.rpc("cancel_deal", { p_deal: chat.id, p_reason: reason }),
    };
  }

  const decline: Sheet = {
    title: "Decline the cancel request?",
    intro: "Tell the client why. The deal carries on.",
    choices: DECLINE_REASONS,
    confirm: "Decline",
    note: { placeholder: "A short note for the client (optional)", max: 300 },
    run: (reason, note) =>
      supabase.rpc("answer_cancel", { p_deal: chat.id, p_accept: false, p_reason: reason, p_note: note }),
  };

  const canEscalate = isClient && !shipped && chat.declined && !waiting && chat.review === "none";

  return (
    <>
      {/* a cancel request, waiting for the shopper */}
      {waiting && !isClient && (
        <div className={line}>
          <p className="font-semibold">The client asked to cancel.</p>
          <p className="text-[10px] text-card-muted">
            The deal is paused until you answer. Answer within {left}, or it cancels automatically with a full refund.
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                act("Agree to cancel? The deal ends and the client is refunded.", () =>
                  supabase.rpc("answer_cancel", { p_deal: chat.id, p_accept: true }),
                )
              }
              className="h-7 bg-card-accent text-[11px] font-semibold text-card-accent-text disabled:opacity-60"
            >
              Agree
            </button>
            <button
              type="button"
              disabled={busy}
              onClick={() => setSheet(decline)}
              className="h-7 border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60"
            >
              Decline
            </button>
          </div>
        </div>
      )}
      {waiting && isClient && (
        <div className={line}>
          <p className="text-card-muted">
            Cancel request sent. The deal is paused until the shopper answers. If they don&apos;t answer within {left}, it cancels
            automatically with a full refund.
          </p>
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              act("Withdraw your cancel request? You can't ask again at this stage.", () =>
                supabase.rpc("withdraw_cancel", { p_deal: chat.id }),
              )
            }
            className="mt-1.5 h-7 border border-card-accent px-3 text-[11px] font-semibold text-card-heading disabled:opacity-60"
          >
            Withdraw request
          </button>
        </div>
      )}

      {/* our team is reviewing a declined cancel */}
      {reviewing && (
        <p className={`${line} text-card-muted`}>
          Our team is reviewing. Deal paused.
        </p>
      )}

      {/* after a decline: ask our team to review, once */}
      {canEscalate && (
        <div className="border-t border-card-muted/15 p-2">
          <button
            type="button"
            disabled={busy}
            onClick={() =>
              act(
                "Ask our team to review? The deal pauses until we decide. Once only.",
                () => supabase.rpc("escalate_cancel", { p_deal: chat.id }),
              )
            }
            className={outline}
          >
            Ask our team to review the decline
          </button>
        </div>
      )}

      {open && (
        <div className="border-t border-card-muted/15 p-2">
          <button type="button" onClick={() => setSheet(open)} className={outline}>
            {openLabel}
          </button>
        </div>
      )}
      {!open && !waiting && !reviewing && isClient && !shipped && chat.requestedThisStage && (
        <p className={`${line} text-card-muted`}>Cancel already asked at this stage.</p>
      )}

      {/* the report and its photos */}
      {chat.report && <ReportBox chat={chat} />}

      {error && <p className={`${line} text-card-down`}>{error}</p>}

      {team}

      {sheet && (
        <ReasonSheet
          sheet={sheet}
          dealId={chat.id}
          onClose={() => setSheet(null)}
          onDone={() => {
            setSheet(null);
            // the deal ended with a card still on hold: drop the hold now
            // (if this doesn't arrive, the database asks again)
            if (chat.payState === "held") fetch("/api/pay/tidy", { method: "POST", keepalive: true }).catch(() => {});
            router.refresh();
          }}
        />
      )}
    </>
  );
}

// The problem report: what it is, where it's at, and its photos.
function ReportBox({ chat }: { chat: DealChat }) {
  const report = chat.report!;
  const [urls, setUrls] = useState<string[]>([]);

  useEffect(() => {
    if (!report.photos.length) return;
    let live = true;
    createClient()
      .storage.from("report-photos")
      .createSignedUrls(report.photos, 3600)
      .then(({ data }) => {
        if (live && data) setUrls(data.map((d) => d.signedUrl).filter(Boolean) as string[]);
      });
    return () => {
      live = false;
    };
  }, [report.photos]);

  const status =
    report.status === "open"
      ? "Being reviewed"
      : report.status === "refunded"
        ? "Full refund"
        : report.status === "part_refunded"
          ? "Part refund"
          : "No refund";

  return (
    <div className={line}>
      <p className="font-semibold">
        Problem: {END_LABELS[report.kind] ?? "Other"} · <span className="text-card-muted">{status}</span>
      </p>
      {urls.length > 0 && (
        <div className="mt-1.5 flex gap-1.5">
          {urls.map((u) => (
            <a key={u} href={u} target="_blank" rel="noreferrer" className="size-10 flex-none overflow-hidden bg-card-muted/15">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={u} alt="Report photo" className="size-full object-cover" />
            </a>
          ))}
        </div>
      )}
    </div>
  );
}
