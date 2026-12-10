import { and, asc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/db/client";
import {
  modifierOptions,
  modifiers,
  productCombinations,
  productImages,
  productModifierOptions,
  productSourceLinks,
  productTags,
  products,
  tags,
} from "@/db/schema";
import { MAX_COMBINATIONS, cartesian, combinationKey, type CombinationOverride } from "@/lib/combinations";
import { ServiceError, type ServiceContext } from "./types";

// Product writes and the reads every price-aware screen shares. No `next/*`
// imports — see ./types.ts and docs/ARCHITECTURE_ROADMAP.md §4.

export interface ModifierInput {
  /** An existing store Modifier. Omitted for a new one, which is then found
   *  by name (case-insensitively) or created — never duplicated. */
  modifierId?: string;
  name: string;
  /** The Option values this Product uses. Existing ones are matched by
   *  value; anything new is added to the store-wide Modifier. */
  values: string[];
}

export interface CombinationInput {
  /** One value per entry of `modifiers`, in the same order. */
  values: string[];
  /** Null or blank = the base price. */
  price: string | null;
  isSold: boolean;
}

export interface SaveProductInput {
  /** Set to edit; omitted to create. */
  productId?: string;
  name: string;
  description?: string;
  /** The base price — what every Combination sells for unless overridden. */
  price: string;
  /** Empty for a Simple product. */
  modifiers: ModifierInput[];
  /** Exceptions to the base price only; anything matching it is dropped. */
  combinations: CombinationInput[];
  sourceLinks: { url: string; note?: string | null }[];
  imageUrls: string[];
  removedImageIds?: string[];
  /** Tag names. Existing Tags are matched case-insensitively; anything new
   *  is added to the store's list. Omitted = leave the Product's Tags alone
   *  (the order wizard's quick-create doesn't ask for them). */
  tags?: string[];
}

export interface SavedModifierGroup {
  id: string;
  name: string;
  options: { id: string; value: string }[];
}

function cleanPrice(raw: string | null | undefined, label: string): string | null {
  const value = (raw ?? "").replace(/,/g, "").trim();
  if (!value) return null;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0) throw new ServiceError(`Enter a valid price for ${label}.`);
  return n.toFixed(2);
}

function cleanUrl(raw: string): string {
  const value = raw.trim();
  let url: URL;
  try {
    url = new URL(value);
  } catch {
    throw new ServiceError(`"${value}" isn't a link — paste the full address, starting with https://.`);
  }
  if (url.protocol !== "https:" && url.protocol !== "http:") {
    throw new ServiceError(`"${value}" isn't a web link.`);
  }
  return url.toString();
}

/** Same name, ignoring case and surrounding space — "colour " is "Colour". */
const norm = (s: string) => s.trim().toLocaleLowerCase();

/**
 * Finds or creates each Modifier and its Options in the store's shared list,
 * returning them in input order with their ids.
 *
 * Reusing by name is the fix for the old form, which inserted a brand-new
 * Modifier every time and so failed the (organization, name) unique index
 * the second time anyone typed "Colour".
 */
async function resolveModifiers(ctx: ServiceContext, input: ModifierInput[]): Promise<SavedModifierGroup[]> {
  const { tx, organizationId } = ctx;
  const groups: SavedModifierGroup[] = [];
  const seen = new Set<string>();

  for (const block of input) {
    const name = block.name.trim();
    const values = [...new Map(block.values.map((v) => v.trim()).filter(Boolean).map((v) => [norm(v), v])).values()];
    if (!name && !block.modifierId) continue;
    if (values.length === 0) throw new ServiceError(`Pick at least one option for ${name || "each modifier"}.`);

    let modifier: { id: string; name: string } | undefined;
    if (block.modifierId) {
      [modifier] = await tx
        .select({ id: modifiers.id, name: modifiers.name })
        .from(modifiers)
        .where(and(eq(modifiers.id, block.modifierId), eq(modifiers.organizationId, organizationId)));
      if (!modifier) throw new ServiceError("That modifier no longer exists — reload and try again.");
    } else {
      [modifier] = await tx
        .select({ id: modifiers.id, name: modifiers.name })
        .from(modifiers)
        .where(and(eq(modifiers.organizationId, organizationId), sql`lower(${modifiers.name}) = ${norm(name)}`));
      if (!modifier) {
        [modifier] = await tx
          .insert(modifiers)
          .values({ organizationId, name })
          .returning({ id: modifiers.id, name: modifiers.name });
      }
    }

    if (seen.has(modifier.id)) throw new ServiceError(`${modifier.name} is on this product twice.`);
    seen.add(modifier.id);

    const existing = await tx
      .select({ id: modifierOptions.id, value: modifierOptions.value, sortOrder: modifierOptions.sortOrder })
      .from(modifierOptions)
      .where(eq(modifierOptions.modifierId, modifier.id));
    const byValue = new Map(existing.map((o) => [norm(o.value), o]));
    let nextSort = existing.reduce((max, o) => Math.max(max, o.sortOrder), -1) + 1;

    const options: { id: string; value: string }[] = [];
    for (const value of values) {
      let option = byValue.get(norm(value));
      if (!option) {
        const [created] = await tx
          .insert(modifierOptions)
          .values({ organizationId, modifierId: modifier.id, value, sortOrder: nextSort++ })
          .returning({ id: modifierOptions.id, value: modifierOptions.value, sortOrder: modifierOptions.sortOrder });
        option = created;
        byValue.set(norm(value), created);
      }
      options.push({ id: option.id, value: option.value });
    }

    groups.push({ id: modifier.id, name: modifier.name, options });
  }

  return groups;
}

const MAX_TAG_LENGTH = 40;

/** Finds or creates each Tag by name, returning ids in input order with
 *  case-insensitive duplicates dropped. */
async function resolveTags(ctx: ServiceContext, names: string[]): Promise<string[]> {
  const { tx, organizationId } = ctx;
  const wanted = [...new Map(names.map((n) => n.trim()).filter(Boolean).map((n) => [norm(n), n])).values()];
  if (wanted.length === 0) return [];
  const tooLong = wanted.find((n) => n.length > MAX_TAG_LENGTH);
  if (tooLong) throw new ServiceError(`"${tooLong}" is too long for a tag — keep it under ${MAX_TAG_LENGTH} characters.`);

  // Insert any that are new; the lower(name) unique index makes a tag typed
  // concurrently by someone else a no-op rather than an error.
  await tx
    .insert(tags)
    .values(wanted.map((name) => ({ organizationId, name })))
    .onConflictDoNothing();
  const rows = await tx
    .select({ id: tags.id, name: tags.name })
    .from(tags)
    .where(and(eq(tags.organizationId, organizationId), inArray(sql`lower(${tags.name})`, wanted.map(norm))));
  const byName = new Map(rows.map((r) => [norm(r.name), r.id]));
  return wanted.map((n) => byName.get(norm(n))).filter((id): id is string => Boolean(id));
}

/**
 * Creates or edits a Product with everything the product form holds: base
 * price, Modifiers and the Options it uses, Combination price exceptions,
 * Source Links and images — in the caller's transaction, so a failure part
 * way leaves nothing half-saved.
 *
 * Modifier attachments, exceptions and links are replaced wholesale on edit:
 * the form always sends the complete set. Removing an Option from a Product
 * doesn't touch past Order Items, which reference Options directly.
 */
export async function saveProduct(
  ctx: ServiceContext,
  input: SaveProductInput,
): Promise<{ productId: string; modifierGroups: SavedModifierGroup[]; price: string }> {
  const { tx, organizationId } = ctx;

  const name = input.name.trim();
  if (!name) throw new ServiceError("Give the product a name.");
  const price = cleanPrice(input.price, name);
  if (price == null) throw new ServiceError("Enter a price.");
  const description = (input.description ?? "").trim();

  const links = input.sourceLinks
    .filter((l) => l.url.trim())
    .map((l, i) => ({ url: cleanUrl(l.url), note: l.note?.trim() || null, sortOrder: i }));
  const seenUrls = new Set<string>();
  for (const l of links) {
    if (seenUrls.has(l.url)) throw new ServiceError("The same link is on this product twice.");
    seenUrls.add(l.url);
  }

  const groups = await resolveModifiers(ctx, input.modifiers);
  const tagIds = input.tags ? await resolveTags(ctx, input.tags) : null;
  const comboCount = groups.reduce((n, g) => n * g.options.length, groups.length ? 1 : 0);
  if (comboCount > MAX_COMBINATIONS) {
    throw new ServiceError(`That's ${comboCount} combinations — split it into separate products (up to ${MAX_COMBINATIONS}).`);
  }

  // Map each submitted Combination onto Option ids. Values are matched the
  // same forgiving way Options are, so "black" in a row still finds "Black".
  const exceptions = new Map<string, { price: string | null; isSold: boolean }>();
  if (groups.length > 0) {
    const valid = new Set(cartesian(groups.map((g) => g.options.map((o) => o.id))).map(combinationKey));
    for (const combo of input.combinations) {
      if (combo.values.length !== groups.length) continue;
      const ids = combo.values.map((v, i) => groups[i].options.find((o) => norm(o.value) === norm(v))?.id);
      if (ids.some((id) => !id)) continue;
      const key = combinationKey(ids as string[]);
      if (!valid.has(key)) continue;
      const comboPrice = cleanPrice(combo.price, combo.values.join(" / "));
      const override = { price: comboPrice === price ? null : comboPrice, isSold: combo.isSold };
      if (override.price == null && override.isSold) continue; // same as having no row
      exceptions.set(key, override);
    }
    if (valid.size > 0 && [...valid].every((k) => exceptions.get(k)?.isSold === false)) {
      throw new ServiceError("Every combination is switched off — leave at least one on sale.");
    }
  }

  let productId = input.productId;
  if (productId) {
    const [updated] = await tx
      .update(products)
      .set({ name, description, price, updatedAt: new Date() })
      .where(and(eq(products.id, productId), eq(products.organizationId, organizationId)))
      .returning({ id: products.id });
    if (!updated) throw new ServiceError("That product doesn't exist here.");
    await tx.delete(productModifierOptions).where(eq(productModifierOptions.productId, productId));
    await tx.delete(productCombinations).where(eq(productCombinations.productId, productId));
    await tx.delete(productSourceLinks).where(eq(productSourceLinks.productId, productId));
  } else {
    const [created] = await tx
      .insert(products)
      .values({ organizationId, name, description, price, createdBy: ctx.userId })
      .returning({ id: products.id });
    productId = created.id;
  }
  // A const, so the narrowing survives into the callbacks below.
  const savedId = productId;

  const optionIds = groups.flatMap((g) => g.options.map((o) => o.id));
  if (optionIds.length > 0) {
    await tx
      .insert(productModifierOptions)
      .values(optionIds.map((modifierOptionId) => ({ organizationId, productId: savedId, modifierOptionId })));
  }
  if (exceptions.size > 0) {
    await tx.insert(productCombinations).values(
      [...exceptions].map(([optionKey, o]) => ({
        organizationId,
        productId: savedId,
        optionKey,
        price: o.price,
        isSold: o.isSold,
      })),
    );
  }
  if (tagIds) {
    if (input.productId) await tx.delete(productTags).where(eq(productTags.productId, productId));
    if (tagIds.length > 0) {
      await tx.insert(productTags).values(tagIds.map((tagId) => ({ organizationId, productId: savedId, tagId })));
    }
  }
  if (links.length > 0) {
    await tx.insert(productSourceLinks).values(links.map((l) => ({ organizationId, productId: savedId, ...l })));
  }

  const removed = input.removedImageIds?.filter(Boolean) ?? [];
  if (removed.length > 0) {
    await tx
      .delete(productImages)
      .where(and(eq(productImages.productId, productId), inArray(productImages.id, removed)));
  }
  const newImages = input.imageUrls.filter(Boolean);
  if (newImages.length > 0) {
    const [{ maxSort }] = await tx
      .select({ maxSort: sql<number>`coalesce(max(${productImages.sortOrder}), -1)` })
      .from(productImages)
      .where(eq(productImages.productId, productId));
    await tx.insert(productImages).values(
      newImages.map((url, i) => ({ organizationId, productId: savedId, url, sortOrder: Number(maxSort) + 1 + i })),
    );
  }

  return { productId, modifierGroups: groups, price };
}

/** Each Product's Combination exceptions, keyed by product id then by
 *  combinationKey. Products with none are absent. */
export async function loadCombinationOverrides(
  tx: Db,
  productIds: string[],
): Promise<Map<string, Map<string, CombinationOverride>>> {
  const out = new Map<string, Map<string, CombinationOverride>>();
  if (productIds.length === 0) return out;
  const rows = await tx
    .select({
      productId: productCombinations.productId,
      optionKey: productCombinations.optionKey,
      price: productCombinations.price,
      isSold: productCombinations.isSold,
    })
    .from(productCombinations)
    .where(inArray(productCombinations.productId, productIds));
  for (const r of rows) {
    const map = out.get(r.productId) ?? new Map<string, CombinationOverride>();
    map.set(r.optionKey, { price: r.price, isSold: r.isSold });
    out.set(r.productId, map);
  }
  return out;
}

/** Each Product's Source Links, in order. */
export async function loadSourceLinks(
  tx: Db,
  productIds: string[],
): Promise<Map<string, { url: string; note: string | null }[]>> {
  const out = new Map<string, { url: string; note: string | null }[]>();
  if (productIds.length === 0) return out;
  const rows = await tx
    .select({ productId: productSourceLinks.productId, url: productSourceLinks.url, note: productSourceLinks.note })
    .from(productSourceLinks)
    .where(inArray(productSourceLinks.productId, productIds))
    .orderBy(asc(productSourceLinks.sortOrder));
  for (const r of rows) {
    const list = out.get(r.productId) ?? [];
    list.push({ url: r.url, note: r.note });
    out.set(r.productId, list);
  }
  return out;
}

/** Each Product's attached Options, grouped by Modifier (alphabetical, then
 *  each Modifier's own option order) — the shape the price helpers take. */
export async function loadModifierGroups(tx: Db, productIds: string[]): Promise<Map<string, SavedModifierGroup[]>> {
  const out = new Map<string, SavedModifierGroup[]>();
  if (productIds.length === 0) return out;
  const rows = await tx
    .select({
      productId: productModifierOptions.productId,
      modifierId: modifiers.id,
      modifierName: modifiers.name,
      optionId: modifierOptions.id,
      optionValue: modifierOptions.value,
    })
    .from(productModifierOptions)
    .innerJoin(modifierOptions, eq(modifierOptions.id, productModifierOptions.modifierOptionId))
    .innerJoin(modifiers, eq(modifiers.id, modifierOptions.modifierId))
    .where(inArray(productModifierOptions.productId, productIds))
    .orderBy(asc(modifiers.name), asc(modifierOptions.sortOrder));
  for (const r of rows) {
    const groups = out.get(r.productId) ?? [];
    let group = groups.find((g) => g.id === r.modifierId);
    if (!group) {
      group = { id: r.modifierId, name: r.modifierName, options: [] };
      groups.push(group);
    }
    group.options.push({ id: r.optionId, value: r.optionValue });
    out.set(r.productId, groups);
  }
  return out;
}

/** Each Product's Tag names, alphabetical. Products with none are absent. */
export async function loadProductTags(tx: Db, productIds: string[]): Promise<Map<string, string[]>> {
  const out = new Map<string, string[]>();
  if (productIds.length === 0) return out;
  const rows = await tx
    .select({ productId: productTags.productId, name: tags.name })
    .from(productTags)
    .innerJoin(tags, eq(tags.id, productTags.tagId))
    .where(inArray(productTags.productId, productIds))
    .orderBy(asc(sql`lower(${tags.name})`));
  for (const r of rows) {
    const list = out.get(r.productId) ?? [];
    list.push(r.name);
    out.set(r.productId, list);
  }
  return out;
}

/** Every Tag in the store, most-used first — the form's suggestions. Tags no
 *  Product carries any more are left out, so a typo removed from its last
 *  Product stops being offered. */
export async function loadStoreTags(tx: Db, organizationId: string): Promise<string[]> {
  const rows = await tx
    .select({ name: tags.name, count: sql<number>`count(*)::int` })
    .from(tags)
    .innerJoin(productTags, eq(productTags.tagId, tags.id))
    .where(eq(tags.organizationId, organizationId))
    .groupBy(tags.id, tags.name)
    .orderBy(sql`count(*) desc`, asc(sql`lower(${tags.name})`));
  return rows.map((r) => r.name);
}
