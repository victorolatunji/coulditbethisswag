"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  ANSWER_HOURS,
  CLIENT_CANCEL_REASONS,
  DECLINE_REASONS,
  SHOPPER_CANCEL_REASONS,
  timeLeft,
  type DealChat,
} from "@/lib/chats";
import { CASE_OUTCOME, casePath } from "@/lib/cases";
import { createClient } from "@/lib/supabase/client";
import { tidyMoney } from "@/lib/tidy";
import { TeamChat } from "@/components/support/TeamChat";
import { AlreadyBought } from "./SendReceipt";
import { ReasonSheet, reportSheet, type Result, type Sheet } from "./ReasonSheet";

// a clearly-a-button outline button, full width, in its own padded strip
const outline =
  "h-8 w-full border border-card-accent text-[11px] font-semibold text-card-heading disabled:opacity-60";
const line = "border-t border-card-muted/15 px-3 py-2 text-[11px]";

// Everything about ending a deal early, under the pinned deal, and Report a
// problem, which opens a case (or the chat with our team, when it can't). Which options show depends on
// who you are and the stage; nobody can cancel once a deal has shipped. Each
// cancel opens a box that says exactly what happens and asks for a reason
// before anything is done.
// "Taking too long" isn't the client's own choice when nothing happened
const SLOW = "Nothing moved for 3 days, or no answer? Then you get all of it back.";

const NO_MARK = "Client gets a full refund. Doesn't count against you.";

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
  const openCase = chat.cases.find((c) => c.status === "open");
  const tried = chat.cases.map((c) => c.kind);
  const report = reportSheet(chat.id, tried);
  const canReport = chat.status === "active" && shipped && isClient && !openCase && report.choices.length > 0;
  const [reporting, setReporting] = useState(false);
  const team = (
    <>
      {/* a case has its own chat with our team; here it's one line */}
      {chat.cases.map((c) => (
        <Link key={c.id} href={casePath(chat.myRole, c.id)} className={`${line} flex items-center justify-between gap-3 font-semibold text-card-heading`}>
          <span className="min-w-0 truncate">
            {c.status === "open" ? "On hold · " : ""}Case {c.no}
            {c.status !== "open" && ` · ${CASE_OUTCOME[c.status]}`}
          </span>
          <span aria-hidden="true">›</span>
        </Link>
      ))}
      <div className="border-t border-card-muted/15 p-2 text-center">
        <button
          type="button"
          onClick={() => (canReport ? setReporting(true) : setHelp(true))}
          className={canReport ? outline : "h-7 px-3 text-[11px] font-semibold text-card-muted underline underline-offset-2"}
        >
          {chat.cases.length && !canReport ? "Ask something else" : "Report a problem"}
        </button>
      </div>
      {reporting && (
        <ReasonSheet
          sheet={report}
          dealId={chat.id}
          onClose={() => setReporting(false)}
          onDone={(id) => router.push(casePath("client", String(id)))}
          link={{
            label: "Ask something else",
            go: () => {
              setReporting(false);
              setHelp(true);
            },
          }}
        />
      )}
      {help && <TeamChat side={chat.myRole} deal={chat.id} onClose={() => setHelp(false)} />}
    </>
  );
  // nothing to end while our team has it: they decide. Before Sourcing the client can still leave.
  if (chat.status !== "active" || (chat.held && !shipped && !(isClient && chat.stage === 0))) return team;

  const supabase = createClient();
  const waiting = !!chat.cancelRequest;
  const paid = chat.payState === "paid" && !chat.held; // we stopped it: they get everything back
  const noAnswer = chat.bought ? "or our team decides" : "or it cancels automatically";
  const reviewing = chat.review === "waiting";
  const wePaid = !!chat.buying?.paid; // our money is in it: only our team ends the deal
  const left = chat.cancelRequestedAt ? timeLeft(chat.cancelRequestedAt, ANSWER_HOURS) : "";

  // a one-tap action with a plain confirm first
  async function act(question: string, run: () => Result) {
    if (!window.confirm(question)) return;
    setBusy(true);
    setError("");
    const { error } = await run();
    setBusy(false);
    if (error) return setError(error.message);
    if (chat.payState) tidyMoney();
    router.refresh();
  }

  // the main option for this person right now
  let open: Sheet | null = null;
  const luxury = "Our team looks at the deal and decides.";
  const choices = paid ? CLIENT_CANCEL_REASONS.map((c) => (c.id === "too_slow" ? { ...c, outcome: chat.luxury && chat.stage > 0 ? luxury : SLOW } : c)) : CLIENT_CANCEL_REASONS;
  let openLabel = "";
  if (!shipped && isClient && chat.stage === 0) {
    openLabel = "Cancel deal";
    open = {
      title: "Cancel this deal?",
      intro:
        chat.payState === "held"
          ? "Ends the deal now. Your card isn't charged."
          : chat.luxury && !chat.held
            ? "Ends the deal now. You get your money back, minus the card fee. It takes 5 to 10 business days."
            : "Ends the deal now. Full refund.",
      choices,
      confirm: "Cancel deal",
      run: (reason) => supabase.rpc("cancel_deal", { p_deal: chat.id, p_reason: reason }),
    };
  } else if (!shipped && isClient && !waiting && !reviewing && !chat.requestedThisStage && !chat.newPrice && !chat.tooLate) {
    openLabel = "Request cancel";
    open = {
      title: "Ask to cancel?",
      intro: chat.luxury
        ? "Our team decides. If you changed your mind, you get your money back, minus the card fee. You can ask once per stage."
        : paid
          ? `Your shopper has ${ANSWER_HOURS} hours to answer${chat.bought ? ", then our team decides" : ""}. If it's cancelled, you get your money back, minus the card fee. You can ask once per stage.`
          : `Your shopper has ${ANSWER_HOURS} hours to answer. ${chat.bought ? "With no answer, our team decides." : "No answer means a full refund."} Once per stage.`,
      choices,
      confirm: "Send request",
      run: (reason) => supabase.rpc("request_cancel", { p_deal: chat.id, p_reason: reason }),
    };
  } else if (!shipped && !isClient && !waiting && !reviewing && !chat.tooLate) {
    openLabel = "Can't complete this deal";
    open = {
      title: wePaid ? "Ask to end this deal?" : "End this deal?",
      intro: wePaid ? "We already paid the store, so our team decides." : "The deal ends. The client gets a full refund.",
      // no mark when we couldn't pay for it
      choices: wePaid ? SHOPPER_CANCEL_REASONS.map((c) => ({ ...c, outcome: "" })) : chat.buying?.canBuy ? SHOPPER_CANCEL_REASONS.map((c) => (c.id === "cant_get" ? { ...c, outcome: NO_MARK } : c)) : SHOPPER_CANCEL_REASONS,
      confirm: wePaid ? "Send to our team" : "End deal",
      run: (reason) => supabase.rpc("cancel_deal", { p_deal: chat.id, p_reason: reason }),
    };
  }

  // not bought as far as we know: "already bought" is the receipt link below, not a reason here
  const canProve = chat.stage === 1 && chat.buyer === "shopper" && !chat.bought;
  // only what the app has a record of; anything else goes in the note
  const reasons = DECLINE_REASONS.filter((c) => c.id === "other" || (c.id === "already_bought" ? chat.bought : chat.stage === 2));
  const decline: Sheet = {
    title: "Decline the cancel request?",
    intro: "Tell the client why. The deal carries on.",
    choices: reasons,
    confirm: "Decline",
    note: { placeholder: reasons.length === 1 ? "Your client sees this" : "A short note for the client (optional)", max: 300 },
    run: (reason, note) =>
      supabase.rpc("answer_cancel", { p_deal: chat.id, p_accept: false, p_reason: reason, p_note: note }),
  };

  const canEscalate = isClient && !shipped && !chat.tooLate && chat.declined && !waiting && chat.review === "none";

  return (
    <>
      {/* a cancel request, waiting for the shopper */}
      {waiting && !isClient && (
        <div className={line}>
          <p className="font-semibold">The client asked to cancel.</p>
          <p className="text-[10px] text-card-muted">
            The deal is paused until you answer. Answer within {left}, {noAnswer}.
          </p>
          <div className="mt-1.5 grid grid-cols-2 gap-1.5">
            <button
              type="button"
              disabled={busy}
              onClick={() =>
                act(wePaid ? "Agree to cancel? We already paid the store, so our team decides." : "Agree to cancel? The deal ends and the client is refunded.", () =>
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
          {canProve && <AlreadyBought chat={chat} />}
        </div>
      )}
      {waiting && isClient && (
        <div className={line}>
          <p className="text-card-muted">
            Cancel request sent. The deal is paused until the shopper answers. If they don&apos;t answer within {left},{" "}
            {chat.bought ? "our team decides" : "it cancels automatically"}.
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
      {!open && !waiting && !reviewing && !canEscalate && !chat.newPrice && isClient && !shipped && chat.requestedThisStage && (
        <p className={`${line} text-card-muted`}>Cancel already asked at this stage.</p>
      )}

      {error && <p className={`${line} text-card-down`}>{error}</p>}

      {team}

      {sheet && (
        <ReasonSheet
          sheet={sheet}
          dealId={chat.id}
          onClose={() => setSheet(null)}
          onDone={() => {
            setSheet(null);
            if (chat.payState) tidyMoney();
            router.refresh();
          }}
        />
      )}
    </>
  );
}
