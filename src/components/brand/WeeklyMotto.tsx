import { cacheLife } from "next/cache";
import { mottoOfTheWeek } from "@/lib/motto";
import { Motto } from "./Motto";

type Side = "client" | "shopper";

// worked out again every hour, so a new line shows soon after Monday starts
async function thisWeek(side: Side) {
  "use cache";
  cacheLife("hours");
  return mottoOfTheWeek(side, Date.now());
}

// This week's line, for Home.
export async function WeeklyMotto({ side }: { side: Side }) {
  return <Motto>{await thisWeek(side)}</Motto>;
}
