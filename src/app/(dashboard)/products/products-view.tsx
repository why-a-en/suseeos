"use client";

import { useMemo, useState } from "react";
import { useQueryState } from "nuqs";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { SearchField } from "@/components/ui/search-field";
import { ProductRow } from "@/components/ui/product-row";
import { SectionHeader } from "@/components/ui/section-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";
import { Thumb } from "@/components/ui/thumb";
import { Badge } from "@/components/ui/badge";

export interface ProductRowData {
  id: string;
  name: string;
  /** "15,000 MMK", or a range when Combinations differ. */
  priceLabel?: string;
  sourceUrl: string | null;
  archived: boolean;
  image?: string;
  modifiers: string[];
  tags: string[];
}

// Tablet table and cards (DataViews). Active first, then Archived, as on
// the phone — the Status column says which, in place of section headers.
const COLUMNS: Column<ProductRowData>[] = [
  {
    key: "name",
    header: "Product",
    className: "w-2/5 max-w-0",
    cell: (p) => (
      <span className={p.archived ? "flex items-center gap-3 opacity-60" : "flex items-center gap-3"}>
        <Thumb src={p.image} size={36} />
        <span className="truncate font-ui text-body-strong text-text-strong">{p.name}</span>
      </span>
    ),
  },
  { key: "price", header: "Price", cell: (p) => <span className="[font-variant-numeric:tabular-nums]">{p.priceLabel ?? "—"}</span> },
  {
    key: "modifiers",
    header: "Modifiers",
    className: "max-w-0",
    cell: (p) => <span className="block truncate text-text-muted">{p.modifiers.length ? p.modifiers.join(" · ") : "—"}</span>,
  },
  {
    key: "tags",
    header: "Tags",
    className: "hidden max-w-0 lg:table-cell",
    cell: (p) => <span className="block truncate text-text-muted">{p.tags.length ? p.tags.join(", ") : "—"}</span>,
  },
  {
    key: "status",
    header: "Status",
    className: "w-28",
    cell: (p) => (p.archived ? <Badge tone="quiet">Archived</Badge> : <Badge>Active</Badge>),
  },
];

function ProductCard({ product }: { product: ProductRowData }) {
  return (
    <>
      <Thumb src={product.image} size={0} radiusClassName="rounded-sm" className="!h-auto !w-full aspect-[4/3]" />
      <span className="flex items-start gap-2">
        <span className="min-w-0 flex-1 truncate font-ui text-body-strong text-text-strong">{product.name}</span>
        {product.archived ? <Badge tone="quiet">Archived</Badge> : null}
      </span>
      <span className="flex items-center justify-between gap-2 border-t border-line-hairline pt-2.5 font-ui text-small">
        <span className="min-w-0 truncate text-text-faint">{product.modifiers.join(" · ") || "No modifiers"}</span>
        <span className="shrink-0 text-text-body [font-variant-numeric:tabular-nums]">{product.priceLabel ?? "—"}</span>
      </span>
    </>
  );
}

export function ProductsView({ products, canCreate }: { products: ProductRowData[]; canCreate: boolean }) {
  const [q, setQ] = useState("");
  const [view, setView] = useListView("products");
  // In the URL so a Tag on a product's page can link straight to its slice
  // of the catalog. Filtering is client-side — the whole list is loaded.
  const [tag, setTag] = useQueryState("tag", { defaultValue: "" });

  // Every Tag in use, most-used first, then A–Z.
  const allTags = useMemo(() => {
    const counts = new Map<string, number>();
    for (const p of products) for (const t of p.tags) counts.set(t, (counts.get(t) ?? 0) + 1);
    return [...counts].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([t]) => t);
  }, [products]);
  // A stale ?tag= (renamed, or its last product untagged) shows everything.
  const activeTag = allTags.includes(tag) ? tag : "";

  const query = q.toLowerCase();
  const filtered = products.filter(
    (p) => p.name.toLowerCase().includes(query) && (!activeTag || p.tags.includes(activeTag)),
  );
  const active = filtered.filter((p) => !p.archived);
  const archived = filtered.filter((p) => p.archived);

  const emptyState = (
        <EmptyState
          icon="package"
          title={q || activeTag ? "No match." : "No products yet."}
          body={
            q && activeTag
              ? `Nothing tagged ${activeTag} under that name.`
              : q
                ? "Nothing in the catalog under that name."
                : activeTag
                  ? `Nothing tagged ${activeTag}.`
                  : "Add the first one to get started."
          }
        />
  );

  return (
    <Screen wide>
      <TopBar
        backHref="/home"
        title="Products"
        eyebrow={`${products.length} products`}
        right={
          <>
            <ViewToggle value={view} onChange={setView} />
            {canCreate ? <IconButton icon="plus" label="Add product" href="/products/new" variant="solid" /> : null}
          </>
        }
      />
      <Toolbar>
        <SearchField value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Search products" />
        {allTags.length > 0 ? (
          <ToggleGroup
            type="single"
            variant="outline"
            size="sm"
            value={activeTag || "__all"}
            // Re-pressing the active chip emits "" — swallow it; the strip
            // always has exactly one selection, "All" included.
            onValueChange={(next) => next && setTag(next === "__all" ? null : next)}
            aria-label="Filter by tag"
            className="-mx-5 mt-2.5 flex-nowrap justify-start overflow-x-auto px-5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
          >
            <ToggleGroupItem value="__all" className="shrink-0 rounded-full px-3.5">
              All
            </ToggleGroupItem>
            {allTags.map((t) => (
              <ToggleGroupItem key={t} value={t} className="shrink-0 rounded-full px-3.5">
                {t}
              </ToggleGroupItem>
            ))}
          </ToggleGroup>
        ) : null}
      </Toolbar>
      <DataViews
        rows={[...active, ...archived]}
        rowKey={(p) => p.id}
        rowHref={(p) => `/products/${p.id}`}
        rowLabel={(p) => p.name}
        columns={COLUMNS}
        card={(p) => <ProductCard product={p} />}
        view={view}
        noun="products"
        resetKey={q + "|" + activeTag}
        empty={emptyState}
        phone={
          filtered.length === 0 ? (
            emptyState
          ) : (
            <>
              {active.length > 0 && <SectionHeader right={`${active.length} active`}>Active</SectionHeader>}
              {active.map((p) => (
                <ProductRow
                  key={p.id}
                  href={`/products/${p.id}`}
                  name={p.name}
                  meta={p.priceLabel}
                  image={p.image}
                  modifiers={p.modifiers}
                  tags={p.tags}
                  sourceUrl={p.sourceUrl}
                />
              ))}
              {archived.length > 0 && <SectionHeader>Archived</SectionHeader>}
              {archived.map((p) => (
                <ProductRow key={p.id} href={`/products/${p.id}`} name={p.name} meta={p.priceLabel} image={p.image} modifiers={p.modifiers} tags={p.tags} archived />
              ))}
            </>
          )
        }
      />
    </Screen>
  );
}
