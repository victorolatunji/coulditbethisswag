"use client";

import { useSyncExternalStore } from "react";
import { chatTime } from "@/lib/chats";

const LOOKS = {
  chat: chatTime, // "10:05" today, "Mon 10:05" this week, "28 Nov" before that
  date: (iso: string) => new Date(iso).toLocaleDateString(),
  time: (iso: string) => `${new Date(iso).toLocaleDateString("en-GB", { weekday: "short" })} ${new Date(iso).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`, // "Tue 10:05"
  day: (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short" }),
};

const never = () => () => {};

// A time in the reader's own time zone. The server runs on UTC and can't
// know theirs, so it leaves this blank and the browser fills it in.
export function LocalTime({ iso, look = "chat" }: { iso: string; look?: keyof typeof LOOKS }) {
  const here = useSyncExternalStore(never, () => true, () => false);
  return <time dateTime={iso}>{here ? LOOKS[look](iso) : "\u00a0"}</time>;
}
