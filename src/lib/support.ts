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
  name?: string | null; // in a case: who from our team wrote it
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
  canReport: boolean; // a client's real report: shipped, and no case open
  tried: string[]; // problems we already decided on this deal
  case: { id: string; no: number } | null; // the one that's open
  help: Help[];
};

// what the pop-up needs when it opens (app/api/team-chat)
export type SupportStart = {
  me: string;
  chatId: string | null; // null: never wrote to us
  readId: number; // the last message they've seen
  messages: SupportMessage[];
  deals: SupportDeal[];
  help: Help[]; // for questions that aren't about a deal
  labels: Record<string, TopicLabel>; // the deals its messages are about, and General
};

// What a message is about: its deal, or General
export const GENERAL = "general";
export type TopicLabel = { title: string; stage: string }; // stage: "" for General
export type Topic = { key: string; messages: SupportMessage[] };
export const topicOf = (m: SupportMessage) => m.deal_id ?? GENERAL;

// one group for each thing they wrote about, the newest one last
export function byTopic(messages: SupportMessage[]): Topic[] {
  const groups = new Map<string, SupportMessage[]>();
  for (const m of messages) groups.set(topicOf(m), [...(groups.get(topicOf(m)) ?? []), m]);
  return [...groups].map(([key, list]) => ({ key, messages: list })).sort((a, b) => a.messages.at(-1)!.id - b.messages.at(-1)!.id);
}

export const REPLY_TIME = "We usually reply within 24 hours";
export const WRONG = "Something's wrong with this deal";
