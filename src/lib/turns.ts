const TURN = 15 * 60_000; // a new set every 15 minutes

// Which items show now. Everyone gets a turn before anyone gets a second
// one, then the order is mixed again. It's worked out from the clock, so
// nothing is stored and everybody sees the same row.
export function takeTurns<T extends { id: string }>(items: T[], spots: number, now: number): T[] {
  if (!items.length || spots <= 0) return [];
  const turn = Math.floor(now / TURN);
  const turnsPerRound = Math.ceil(items.length / spots);
  const round = Math.floor(turn / turnsPerRound);
  const mixed = [...items].sort((a, b) => mix(a.id, round) - mix(b.id, round) || (a.id < b.id ? -1 : 1));
  const start = (turn % turnsPerRound) * spots;
  // the last set of a round may be short: fill it up from the start
  return [...mixed.slice(start, start + spots), ...mixed.slice(0, start)].slice(0, spots);
}

// a number that looks random, but is the same for the same item and round
function mix(id: string, round: number) {
  let h = 2166136261 ^ round;
  for (let i = 0; i < id.length; i++) h = Math.imul(h ^ id.charCodeAt(i), 16777619);
  h = Math.imul(h ^ (h >>> 15), 2246822507);
  h = Math.imul(h ^ (h >>> 13), 3266489909);
  return (h ^ (h >>> 16)) >>> 0;
}
