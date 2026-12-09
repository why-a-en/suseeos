import "server-only";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import { modifierOptions, modifiers, productImages, productModifierOptions, products } from "@/db/schema";
import { loadCombinationOverrides, loadModifierGroups, loadProductTags, loadSourceLinks } from "@/services/products";
import type { ProductFormInitial, StoreModifier } from "./model";

/** Every Modifier in the store with its Options, for the picker — most-used
 *  first, since that's usually the one meant. */
export async function loadStoreModifiers(tx: Db, organizationId: string): Promise<StoreModifier[]> {
  const rows = await tx
    .select({ id: modifiers.id, name: modifiers.name, value: modifierOptions.value })
    .from(modifiers)
    .leftJoin(modifierOptions, eq(modifierOptions.modifierId, modifiers.id))
    .where(eq(modifiers.organizationId, organizationId))
    .orderBy(asc(modifiers.name), asc(modifierOptions.sortOrder));

  const usage = await tx
    .select({
      modifierId: modifierOptions.modifierId,
      count: sql<number>`count(distinct ${productModifierOptions.productId})::int`,
    })
    .from(productModifierOptions)
    .innerJoin(modifierOptions, eq(modifierOptions.id, productModifierOptions.modifierOptionId))
    .where(eq(productModifierOptions.organizationId, organizationId))
    .groupBy(modifierOptions.modifierId);
  const countBy = new Map(usage.map((u) => [u.modifierId, Number(u.count)]));

  const byId = new Map<string, StoreModifier>();
  for (const r of rows) {
    const m = byId.get(r.id) ?? { id: r.id, name: r.name, options: [], productCount: countBy.get(r.id) ?? 0 };
    if (r.value) m.options.push(r.value);
    byId.set(r.id, m);
  }
  return [...byId.values()].sort((a, b) => b.productCount - a.productCount || a.name.localeCompare(b.name));
}

/** A saved Product in the form's shape. Null when it isn't this store's. */
export async function loadProductForForm(
  tx: Db,
  organizationId: string,
  productId: string,
  storeModifiers: StoreModifier[],
): Promise<{ status: "active" | "archived"; name: string; initial: ProductFormInitial } | null> {
  const [product] = await tx
    .select()
    .from(products)
    .where(and(eq(products.id, productId), eq(products.organizationId, organizationId)))
    .limit(1);
  if (!product) return null;

  const [images, groups, links, overrides, productTags] = await Promise.all([
    tx
      .select({ id: productImages.id, url: productImages.url })
      .from(productImages)
      .where(eq(productImages.productId, productId))
      .orderBy(asc(productImages.sortOrder)),
    loadModifierGroups(tx, [productId]).then((m) => m.get(productId) ?? []),
    loadSourceLinks(tx, [productId]).then((m) => m.get(productId) ?? []),
    loadCombinationOverrides(tx, [productId]).then((m) => m.get(productId)),
    loadProductTags(tx, [productId]).then((m) => m.get(productId) ?? []),
  ]);

  // Option id → [modifier index, value], to turn each stored optionKey back
  // into one value per Modifier in the form's order.
  const where = new Map<string, [number, string]>();
  groups.forEach((g, i) => g.options.forEach((o) => where.set(o.id, [i, o.value])));
  const combinations: ProductFormInitial["combinations"] = [];
  for (const [key, o] of overrides ?? []) {
    const values = new Array<string>(groups.length);
    const ids = key.split(",");
    if (ids.length !== groups.length) continue; // an Option was detached since
    let ok = true;
    for (const id of ids) {
      const hit = where.get(id);
      if (!hit) ok = false;
      else values[hit[0]] = hit[1];
    }
    if (ok) combinations.push({ values, price: o.price, isSold: o.isSold });
  }

  return {
    status: product.status,
    name: product.name,
    initial: {
      name: product.name,
      description: product.description,
      price: product.price ? String(Number(product.price)) : "",
      images,
      sourceLinks: links,
      tags: productTags,
      modifiers: groups.map((g) => {
        const store = storeModifiers.find((s) => s.id === g.id);
        const selected = g.options.map((o) => o.value);
        const options = store ? store.options : selected;
        return { modifierId: g.id, name: g.name, options, selected: options.filter((o) => selected.includes(o)) };
      }),
      combinations: combinations.map((c) => ({ ...c, price: c.price ? String(Number(c.price)) : null })),
    },
  };
}
