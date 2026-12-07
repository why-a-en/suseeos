"use server";

import { redirect } from "next/navigation";
import { revalidatePath } from "next/cache";
import { and, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { products } from "@/db/schema";
import { getUploadUrl, buildImageKey } from "@/lib/storage";
import { saveProduct, type SaveProductInput, type SavedModifierGroup } from "@/services/products";
import { ServiceError } from "@/services/types";

/**
 * Hands the browser a short-lived URL it can PUT an image to directly
 * (src/lib/storage.ts) — called from the client image-upload widget before
 * the main product form is submitted, not as a form action itself.
 */
export async function getProductImageUploadUrlAction(filename: string, contentType: string) {
  const user = await requireUser();
  const key = buildImageKey(user.organizationId, "product", filename);
  return getUploadUrl(key, contentType);
}

/**
 * Creates or edits a Product from the product form (ProductForm): base price,
 * Modifiers, Combination price exceptions, Source Links and images, all in
 * one transaction — see saveProduct.
 *
 * A broken rule comes back as `{ error }` rather than a throw, because
 * production Server Actions mask a thrown message. Success redirects: back
 * to the Products list on create (the agent is usually adding several in a
 * row), to the product's own read-only page on edit (to see the result).
 */
export async function saveProductAction(input: SaveProductInput): Promise<{ error: string }> {
  let productId: string;
  try {
    ({ productId } = await withCurrentOrganization((ctx) => saveProduct(ctx, input)));
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }

  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath(`/products/${productId}/edit`);
  revalidatePath("/orders/new");
  revalidatePath("/purchase-queue");
  redirect(input.productId ? `/products/${productId}?saved=1` : "/products?created=1");
}

export interface InlineProduct {
  id: string;
  name: string;
  price: string;
  sourceLinks: { url: string; note: string | null }[];
  images: string[];
  modifierGroups: SavedModifierGroup[];
}

/**
 * The order wizard's inline "new product" sub-step. Same saveProduct as the
 * full form, but it returns the created row instead of redirecting — a
 * redirect would throw away the cart the wizard holds in client state — in
 * the shape the wizard's picker renders, so the product is addable the
 * instant it lands.
 *
 * Takes FormData because the wizard's form carries ModifierFieldsList
 * (repeated `modifierName`/`modifierOptions` pairs) and ImageUploadField's
 * hidden `imageUrls`. A Modifier typed here that the store already has is
 * reused, not duplicated. No per-Combination prices in this quick path:
 * everything sells at the one price until someone edits the product.
 */
export async function createProductInlineAction(formData: FormData): Promise<InlineProduct | { error: string }> {
  const names = formData.getAll("modifierName").map((v) => String(v).trim());
  const optionLists = formData.getAll("modifierOptions").map((v) => String(v));
  const modifiers = names
    .map((name, i) => ({ name, values: (optionLists[i] ?? "").split(",").map((v) => v.trim()).filter(Boolean) }))
    .filter((m) => m.name && m.values.length > 0);
  const sourceUrl = String(formData.get("sourceUrl") ?? "").trim();
  const input: SaveProductInput = {
    name: String(formData.get("name") ?? ""),
    description: String(formData.get("description") ?? ""),
    price: String(formData.get("price") ?? ""),
    modifiers,
    combinations: [],
    sourceLinks: sourceUrl ? [{ url: sourceUrl }] : [],
    imageUrls: formData.getAll("imageUrls").map(String).filter(Boolean),
  };

  try {
    const saved = await withCurrentOrganization((ctx) => saveProduct(ctx, input));
    revalidatePath("/products");
    return {
      id: saved.productId,
      name: input.name.trim(),
      price: saved.price,
      sourceLinks: input.sourceLinks.map((l) => ({ url: l.url, note: null })),
      images: input.imageUrls,
      modifierGroups: saved.modifierGroups,
    };
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
}

export async function setProductStatusAction(productId: string, status: "active" | "archived") {
  await withCurrentOrganization(async ({ organizationId, tx }) => {
    await tx
      .update(products)
      .set({ status, updatedAt: new Date() })
      .where(and(eq(products.id, productId), eq(products.organizationId, organizationId)));
  });
  revalidatePath("/products");
  revalidatePath(`/products/${productId}`);
  revalidatePath(`/products/${productId}/edit`);
}
