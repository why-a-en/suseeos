// Where an Order's request came in. Lives here rather than only in the
// schema so client components (the order wizard, the detail page) can use
// the list and its labels without importing the database module. The
// `order_source` Postgres enum in src/db/schema.ts is built from this list.
export const ORDER_SOURCES = ["facebook", "viber", "tiktok", "other"] as const;

export type OrderSource = (typeof ORDER_SOURCES)[number];

export const ORDER_SOURCE_LABELS: Record<OrderSource, string> = {
  facebook: "Facebook",
  viber: "Viber",
  tiktok: "TikTok",
  other: "Other",
};

export function isOrderSource(value: unknown): value is OrderSource {
  return typeof value === "string" && (ORDER_SOURCES as readonly string[]).includes(value);
}
