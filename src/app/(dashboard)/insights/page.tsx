import { and, eq, gte } from "drizzle-orm";
import { requireAdmin } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { resolveDateWindow } from "@/lib/date-range";
import { orders, orderItems, products } from "@/db/schema";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { StatTile } from "@/components/ui/stat-tile";
import { SectionHeader } from "@/components/ui/section-header";
import { RangeToggle } from "./range-toggle";
import { parseInsightsRange } from "./range";

// The stages an item moves through, in order — cancelled is reported as its
// own tile rather than a bar, since it isn't somewhere an item is headed.
// See docs/adr/0001-order-item-lifecycle-and-packing.md.
const PIPELINE = [
  { status: "to_buy", label: "To buy" },
  { status: "unsourced", label: "Unsourced" },
  { status: "purchased", label: "Purchased" },
  { status: "received", label: "Received" },
  { status: "packed", label: "Packed" },
  { status: "sent", label: "Sent" },
] as const;

const TOP_PRODUCTS = 5;

const compact = new Intl.NumberFormat("en", { notation: "compact", maximumFractionDigits: 1 });

interface Insights {
  orderCount: number;
  customerCount: number;
  sales: number;
  /** Some ordered item was saved without a price, so `sales` is a floor. */
  salesIncomplete: boolean;
  cancelledCount: number;
  pipeline: Record<(typeof PIPELINE)[number]["status"], number>;
  topProducts: { productId: string; name: string; quantity: number }[];
}

/**
 * Admin-only: how the Store is doing, over a rolling 7- or 30-day window.
 *
 * Everything is anchored on Orders *placed* in the window (drafts excluded),
 * then read through their items' current status — so "Pipeline" answers
 * "of what came in this week, where is it now?" rather than mixing an
 * all-time backlog with this week's throughput. Same server-local-day
 * caveat as home/page.tsx's "today".
 */
export default async function InsightsPage({ searchParams }: { searchParams: Promise<{ range?: string }> }) {
  await requireAdmin();
  const range = parseInsightsRange((await searchParams).range);
  const { from } = resolveDateWindow({ range });

  const data = await withCurrentOrganization(async ({ organizationId, tx }): Promise<Insights> => {
    const rows = await tx
      .select({
        orderId: orders.id,
        customerId: orders.customerId,
        status: orderItems.status,
        quantity: orderItems.quantity,
        productId: products.id,
        productName: products.name,
        price: orderItems.unitPrice,
      })
      .from(orders)
      .leftJoin(orderItems, eq(orderItems.orderId, orders.id))
      .leftJoin(products, eq(products.id, orderItems.productId))
      .where(and(eq(orders.organizationId, organizationId), gte(orders.placedAt, from!)));

    const orderIds = new Set<string>();
    const customerIds = new Set<string>();
    const pipeline = { to_buy: 0, unsourced: 0, purchased: 0, received: 0, packed: 0, sent: 0 };
    const byProduct = new Map<string, { productId: string; name: string; quantity: number }>();
    let sales = 0;
    let salesIncomplete = false;
    let cancelledCount = 0;

    for (const r of rows) {
      orderIds.add(r.orderId);
      customerIds.add(r.customerId);
      // An order with no items yet — the left joins yield one all-null row.
      if (!r.status || !r.productId || r.quantity == null) continue;
      if (r.status === "cancelled") {
        cancelledCount += 1;
        continue;
      }
      pipeline[r.status] += 1;
      if (r.price == null) salesIncomplete = true;
      else sales += Number(r.price) * r.quantity;
      const p = byProduct.get(r.productId) ?? { productId: r.productId, name: r.productName ?? "", quantity: 0 };
      p.quantity += r.quantity;
      byProduct.set(r.productId, p);
    }

    return {
      orderCount: orderIds.size,
      customerCount: customerIds.size,
      sales,
      salesIncomplete,
      cancelledCount,
      pipeline,
      topProducts: [...byProduct.values()].sort((a, b) => b.quantity - a.quantity).slice(0, TOP_PRODUCTS),
    };
  });

  const pipelineMax = Math.max(1, ...Object.values(data.pipeline));

  return (
    <Screen wide>
      <TopBar brand title="Insights" eyebrow="Admin" />
      <ScrollBody>
        <div className="md:mx-auto md:max-w-[960px] md:px-3 md:pt-2">
          <RangeToggle>
            <div className="grid grid-cols-2 gap-3 px-5 pt-4 md:grid-cols-4">
              <StatTile value={data.orderCount} label="Orders" />
              <StatTile value={`${compact.format(data.sales)}${data.salesIncomplete ? "+" : ""}`} label="Sales · MMK" />
              <StatTile value={data.customerCount} label="Customers" />
              <StatTile value={data.cancelledCount} label="Cancelled items" />
            </div>
            {data.salesIncomplete ? (
              <p className="px-5 pt-2 font-ui text-small text-text-faint">+ Some products have no price, so sales is a minimum.</p>
            ) : null}

            {/* Tablet: pipeline and top products side by side. */}
            <div className="md:grid md:grid-cols-2 md:items-start md:gap-2">
              <div>
                <SectionHeader sticky={false} className="mt-3" right="items">
                  Pipeline
                </SectionHeader>
                <div className="grid gap-2.5 px-5 pb-2">
                  {PIPELINE.map(({ status, label }) => {
                    const n = data.pipeline[status];
                    return (
                      <div key={status} className="flex items-center gap-3">
                        <span className="w-20 shrink-0 font-ui text-small text-text-muted">{label}</span>
                        <div className="h-2.5 min-w-0 flex-1 overflow-hidden rounded-full bg-surface-sunken">
                          <div className="h-full rounded-full bg-surface-invert" style={{ width: `${(n / pipelineMax) * 100}%` }} />
                        </div>
                        <span className="w-8 shrink-0 text-right font-ui text-small-strong text-text-strong [font-variant-numeric:tabular-nums]">{n}</span>
                      </div>
                    );
                  })}
                </div>
              </div>

              <div>
                <SectionHeader sticky={false} className="mt-3">
                  Top products
                </SectionHeader>
                {data.topProducts.length === 0 ? (
                  <p className="px-5 pb-6 font-ui text-small text-text-faint">No orders placed in this window yet.</p>
                ) : (
                  <ol className="mx-5 mb-6 overflow-hidden rounded-md border border-line-hairline bg-surface-card">
                    {data.topProducts.map((p, i) => (
                      <li
                        key={p.productId}
                        className={"flex items-center gap-3 px-4 py-3 " + (i < data.topProducts.length - 1 ? "border-b border-line-hairline" : "")}
                      >
                        <span className="w-4 shrink-0 font-mono text-label text-text-faint">{i + 1}</span>
                        <span className="min-w-0 flex-1 truncate font-ui text-body-strong text-text-strong">{p.name}</span>
                        <span className="shrink-0 font-ui text-small text-text-muted [font-variant-numeric:tabular-nums]">{p.quantity} pcs</span>
                      </li>
                    ))}
                  </ol>
                )}
              </div>
            </div>
          </RangeToggle>
        </div>
      </ScrollBody>
    </Screen>
  );
}
