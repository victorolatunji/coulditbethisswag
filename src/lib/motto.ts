// The motto. The first line of each list is the real one and never changes on
// the opening screen, sign-in pages, emails and link previews. On Home it's
// reworded: a new line every Monday, then round again. To change the weekly
// lines, edit or add to these lists.
export const MOTTOS = {
  client: [
    "You name the SWAG, we find it.",
    "Got SWAG in mind? We'll find it.",
    "Your SWAG is out there. We'll find it.",
    "Say the SWAG. We'll track it down.",
    "Hard to find SWAG? Name it.",
    "Name the SWAG. We're on it.",
  ],
  shopper: [
    "They name the SWAG, you find it.",
    "Someone wants SWAG. You know where.",
    "SWAG wanted. Go find it.",
    "The harder the SWAG, the better the find.",
  ],
} as const;

const FIRST_MONDAY = Date.UTC(2026, 11, 21); // the week that shows the first line
const WEEK = 7 * 24 * 3600_000;

// Weeks start on Monday at 00:00 UTC, the same as the Heat Chart.
export function mottoOfTheWeek(side: keyof typeof MOTTOS, now: number) {
  const lines = MOTTOS[side];
  const week = Math.max(0, Math.floor((now - FIRST_MONDAY) / WEEK));
  return lines[week % lines.length];
}
