"use client";

import { useState } from "react";
import Link from "next/link";
import { ToastFromQuery } from "@/components/toast-from-query";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { SectionHeader } from "@/components/ui/section-header";
import { PhotoGallery } from "@/components/ui/photo-gallery";
import { ImageViewer } from "@/components/ui/image-viewer";
import { Icon } from "@/components/icon";
import { linkHost, shortUrl } from "@/lib/source-links";
import { cn } from "@/lib/utils";

/** A Combination priced off the base, or switched off (`price: null`). */
export interface PriceException {
  label: string;
  price: string | null;
}

/**
 * The product, read-only, laid out the way staff recognise it: photo first,
 * then name and price, then what the customer can pick and where the
 * Supplier buys it.
 *
 * Nothing on this screen edits anything — the one way in is the TopBar's
 * Edit. That's deliberate: the old page was the edit form itself, so every
 * visit to look something up was one stray tap from changing it. Here the
 * only live targets are photos (open full screen) and source links (open
 * the listing), and each source link is a whole full-bleed row rather than
 * a thin line of text sitting next to another control.
 */
export function ProductDetailView({
  product,
  images,
  tags,
  modifiers,
  combinationCount,
  exceptions,
  sourceLinks,
  canEdit,
}: {
  product: {
    id: string;
    name: string;
    description: string;
    archived: boolean;
    priceLabel: string;
    basePrice: string | null;
  };
  images: string[];
  tags: string[];
  modifiers: { id: string; name: string; options: string[] }[];
  combinationCount: number;
  exceptions: PriceException[];
  sourceLinks: { url: string; note: string | null }[];
  canEdit: boolean;
}) {
  const [current, setCurrent] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const notSold = exceptions.filter((e) => e.price === null).length;

  return (
    <Screen>
      <ToastFromQuery param="saved" message="Product saved." />
      <TopBar
        title={product.name}
        backHref="/products"
        right={
          canEdit ? (
            <Button asChild variant="secondary" size="sm" className="active:scale-95">
              <Link href={`/products/${product.id}/edit`}>
                <Icon name="pencil" size={15} />
                Edit
              </Link>
            </Button>
          ) : null
        }
      />

      <ScrollBody>
        <div className="px-5 pt-4">
          <PhotoGallery images={images} name={product.name} current={current} onCurrent={setCurrent} onOpen={setViewing} />
        </div>

        <div className="grid gap-1.5 px-5 pt-5">
          {product.archived ? (
            <Badge tone="quiet" className="justify-self-start">
              Archived — hidden from new orders
            </Badge>
          ) : (
            <span className="font-mono text-label tracking-label uppercase text-text-faint">Active</span>
          )}
          <h1 className="font-display text-display-sm tracking-display text-text-strong [overflow-wrap:anywhere]">{product.name}</h1>
          <p className="font-ui text-title font-semibold text-text-strong [font-variant-numeric:tabular-nums]">{product.priceLabel}</p>
          {tags.length > 0 ? (
            <ul className="flex flex-wrap gap-1.5 pt-1" aria-label="Tags">
              {tags.map((t) => (
                <li key={t}>
                  <Link
                    href={`/products?tag=${encodeURIComponent(t)}`}
                    className="inline-flex h-7 items-center gap-1 rounded-full border border-line-hairline bg-surface-card px-2.5 font-ui text-small text-text-body no-underline outline-none transition-[background-color,scale] duration-fast ease-standard hover:bg-surface-hover active:scale-95 active:bg-surface-hover focus-visible:shadow-[var(--focus-ring)]"
                  >
                    <Icon name="tag" size={12} />
                    {t}
                  </Link>
                </li>
              ))}
            </ul>
          ) : null}
        </div>

        <p
          className={cn(
            "px-5 pt-3 font-ui whitespace-pre-line [overflow-wrap:anywhere]",
            product.description ? "text-body text-text-body" : "text-small text-text-faint",
          )}
        >
          {product.description || "No description yet."}
        </p>

        {modifiers.length > 0 ? (
          <section className="pt-6">
            <SectionHeader sticky={false} right={`${combinationCount} combination${combinationCount === 1 ? "" : "s"}`}>
              Modifiers
            </SectionHeader>
            <dl className="grid gap-3 px-5 pt-1">
              {modifiers.map((m) => (
                <div key={m.id} className="grid grid-cols-[5.5rem_1fr] items-start gap-3">
                  <dt className="truncate pt-1.5 font-ui text-small-strong text-text-muted">{m.name}</dt>
                  <dd className="flex flex-wrap gap-1.5">
                    {m.options.map((o) => (
                      <span
                        key={o}
                        className="inline-flex h-8 items-center rounded-full border border-line-hairline bg-surface-card px-3 font-ui text-small text-text-strong"
                      >
                        {o}
                      </span>
                    ))}
                  </dd>
                </div>
              ))}
            </dl>

            {exceptions.length > 0 ? (
              <div className="mx-5 mt-4 rounded-md border border-line-hairline bg-surface-card">
                <div className="flex items-baseline justify-between gap-3 border-b border-line-hairline px-3.5 py-2.5">
                  <span className="font-ui text-small-strong text-text-strong">Price exceptions</span>
                  <span className="font-ui text-small text-text-faint [font-variant-numeric:tabular-nums]">
                    Base {product.basePrice ? `${Number(product.basePrice).toLocaleString()} MMK` : "—"}
                    {notSold ? ` · ${notSold} not sold` : ""}
                  </span>
                </div>
                <ul className="grid">
                  {exceptions.map((e, i) => (
                    <li
                      key={e.label}
                      className={cn("flex items-baseline justify-between gap-3 px-3.5 py-2", i > 0 && "border-t border-line-hairline")}
                    >
                      <span className={cn("min-w-0 truncate font-ui text-small", e.price === null ? "text-text-faint line-through" : "text-text-body")}>
                        {e.label}
                      </span>
                      <span className="shrink-0 font-ui text-small-strong text-text-strong [font-variant-numeric:tabular-nums]">
                        {e.price === null ? "Not sold" : `${Number(e.price).toLocaleString()} MMK`}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}
          </section>
        ) : null}

        <section className="pt-6 pb-12">
          <SectionHeader sticky={false}>Where to buy</SectionHeader>
          {sourceLinks.length === 0 ? (
            <p className="px-5 font-ui text-small text-text-faint">
              No source links yet.{canEdit ? " Add one from Edit so the Supplier knows where to buy it." : ""}
            </p>
          ) : (
            <ul className="border-t border-line-hairline">
              {sourceLinks.map((link, i) => (
                <li key={`${link.url}-${i}`}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noreferrer"
                    className={cn(
                      "flex min-h-14 items-center gap-3 border-b border-line-hairline px-5 py-2.5 no-underline outline-none",
                      "transition-colors duration-fast ease-standard",
                      "hover:bg-surface-hover active:bg-surface-hover focus-visible:bg-surface-hover focus-visible:shadow-[var(--focus-ring)]",
                    )}
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-ui text-body-strong text-text-strong">
                        {link.note || linkHost(link.url)}
                      </span>
                      <span className="truncate font-ui text-small text-text-faint">
                        {link.note ? `${linkHost(link.url)} · ` : ""}
                        {shortUrl(link.url)}
                      </span>
                    </span>
                    <span className="shrink-0 text-text-muted">
                      <Icon name="external-link" size={17} />
                    </span>
                  </a>
                </li>
              ))}
            </ul>
          )}
        </section>
      </ScrollBody>

      <ImageViewer images={images} index={viewing} onIndexChange={setViewing} title={product.name} />
    </Screen>
  );
}
