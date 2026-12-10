/** How far back a best day counts. Short enough that one freak day doesn't
 *  stay out of reach forever. */
export const BEST_DAY_WINDOW = 30;

export interface AgentProgress {
  today: number;
  /** The last 7 days, today included. */
  week: number;
  /** The 7 days before those. */
  lastWeek: number;
  /** The best day in the window *before* today — what today is up against. */
  bestBefore: number;
}

/** Counts a Support Agent's own Orders for their Home. Days are compared as
 *  YYYY-MM-DD strings from `dayOf`, so the caller decides whose calendar
 *  they're in (Myanmar's, not the server's). */
export function agentProgress(placedAt: Date[], dayOf: (date: Date) => string, now: Date): AgentProgress {
  const today = Date.parse(dayOf(now));
  const perDay = new Map<number, number>();
  for (const date of placedAt) {
    const daysAgo = Math.round((today - Date.parse(dayOf(date))) / 86_400_000);
    perDay.set(daysAgo, (perDay.get(daysAgo) ?? 0) + 1);
  }

  const sum = (from: number, to: number) => {
    let n = 0;
    for (let d = from; d <= to; d++) n += perDay.get(d) ?? 0;
    return n;
  };
  let bestBefore = 0;
  for (let d = 1; d < BEST_DAY_WINDOW; d++) bestBefore = Math.max(bestBefore, perDay.get(d) ?? 0);

  return { today: perDay.get(0) ?? 0, week: sum(0, 6), lastWeek: sum(7, 13), bestBefore };
}

/** The line under the greeting: always the next thing within reach. */
export function agentEncouragement({ today, bestBefore }: AgentProgress): string {
  if (today > bestBefore) return "New best day!";
  if (bestBefore === 0) return "Your first order today starts the count.";
  if (today === bestBefore) return "You've matched your best day.";
  const left = bestBefore - today;
  return `${left} more ${left === 1 ? "order" : "orders"} to match your best day.`;
}
