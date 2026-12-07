// Shared by the page (server) and the toggle (client) — kept out of both so
// neither has to import the other's runtime.
export const INSIGHTS_RANGES = ["7d", "30d"] as const;
export type InsightsRange = (typeof INSIGHTS_RANGES)[number];

export function parseInsightsRange(value: string | undefined): InsightsRange {
  return INSIGHTS_RANGES.includes(value as InsightsRange) ? (value as InsightsRange) : "7d";
}
