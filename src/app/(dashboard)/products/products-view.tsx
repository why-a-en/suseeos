"use client";

import { useMemo, useState } from "react";
import { useQueryState } from "nuqs";
import { Screen, ScrollBody, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { SearchField } from "@/components/ui/search-field";
import { ProductRow } from "@/components/ui/product-row";
import { SectionHeader } from "@/components/ui/section-header";
import { EmptyState } from "@/components/ui/empty-state";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";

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

export function ProductsView({ products, canCreate }: { products: ProductRowData[]; canCreate: boolean }) {
  const [q, setQ] = useState("");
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

  return (
    <Screen>
      <TopBar
        backHref="/home"
        title="Products"
        eyebrow={`${products.length} products`}
        right={
          canCreate ? <IconButton icon="plus" label="Add product" href="/products/new" variant="solid" /> : null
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
      <ScrollBody>
        {filtered.length === 0 ? (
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
        )}
      </ScrollBody>
    </Screen>
  );
}
