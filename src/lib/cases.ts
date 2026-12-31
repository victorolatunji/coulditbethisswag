// Cases: a problem reported after a piece has shipped. One case has two chats,
// our team with the client and our team with the shopper, and neither can
// read the other's. See the case_chat migration.
import { PROBLEM_KINDS } from "@/lib/chats";
import type { SupportMessage, SupportSide } from "@/lib/support";

export const CASE_COLUMNS = "id, chat_id, from_team, kind, name, body, photos, created_at";

export type CaseStatus = "open" | "refunded" | "part_refunded" | "rejected";
export const CASE_OUTCOME: Record<CaseStatus, string> = { open: "Open", refunded: "Full refund", part_refunded: "Part refund", rejected: "No refund" };
export const CASE_KIND: Record<string, string> = Object.fromEntries(PROBLEM_KINDS.map((k) => [k.id, k.label]));

// how someone from our team is named in a case
export const teamName = (name: string) => `${name} · CouldItBeThis`;
export const casePath = (side: SupportSide, id: string) => `${side === "shopper" ? "/shopper" : ""}/cases/${id}`;

export type CaseRow = { id: string; no: number; kind: string; status: CaseStatus; returning: boolean; title: string; unread: boolean; at: string };

// one case, as its client or its shopper sees it
export type Case = {
  id: string;
  no: number;
  side: SupportSide;
  me: string;
  chatId: string;
  dealId: string;
  title: string;
  picture: { src: string; cutOut: boolean } | null;
  amount: string | null; // what the client paid, or the quote the shopper agreed on
  step: string;
  kind: string;
  photos: string[]; // links that run out
  status: CaseStatus;
  refund: string | null;
  // it has to come back first. Only the client gets the label.
  back: { mine: boolean; to: "us" | "shopper"; label: string | null; courier: string | null; tracking: string | null; url: string | null } | null;
  canReopen: boolean;
  team: string; // our name in cases
  messages: SupportMessage[]; // case_messages: no deal or topic on these
};

export const caseLabel = (c: Pick<CaseRow, "status" | "returning">) => (c.returning ? "Waiting for the return" : CASE_OUTCOME[c.status]);
