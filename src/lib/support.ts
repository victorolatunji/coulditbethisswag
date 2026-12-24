// The chat with our team (CouldItBeThis), for clients and shoppers: one
// ongoing chat each, on each side. See the team_chat migration.

export type SupportSide = "client" | "shopper";

export type SupportMessage = {
  id: number;
  chat_id: string;
  from_team: boolean;
  kind: "user" | "system";
  deal_id: string | null;
  topic: string | null; // the question they started from
  body: string;
  photos: string[];
  created_at: string;
};
export const MESSAGE_COLUMNS = "id, chat_id, from_team, kind, deal_id, topic, body, photos, created_at";

// a likely question with its automatic answer
export type Help = { q: string; a: string };

export type SupportDeal = {
  id: string;
  title: string;
  status: string; // "Sourcing", "Finished"...
  active: boolean;
  paused: boolean; // already on hold or waiting for an answer
  canReport: boolean; // a client's real report: shipped, and none sent yet
  help: Help[];
};

// what the pop-up needs when it opens (app/api/team-chat)
export type SupportStart = {
  me: string;
  chatId: string | null; // null: never wrote to us
  messages: SupportMessage[];
  deals: SupportDeal[];
  help: Help[]; // for questions that aren't about a deal
  titles: Record<string, string>; // the deals its messages are about
};

export const REPLY_TIME = "We usually reply within 24 hours";
export const WRONG = "Something's wrong with this deal";
