"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { canManageCustomers, deleteCustomer, updateCustomer } from "@/services/customers";
import { ServiceError } from "@/services/types";

// Thin wrappers. The rules — required fields, what blocks a delete — live in
// src/services/customers.ts. What stays here is what a service cannot do:
// check the session's role, tell Next.js what to re-render, and turn a
// ServiceError into a message the client can show (a thrown error's message
// is redacted in production). See docs/ARCHITECTURE_ROADMAP.md §4.

export type CustomerActionResult = { error?: string };

/** Hiding the row link from Suppliers is not access control — this is. */
async function requireCustomerManager() {
  const user = await requireUser();
  if (!canManageCustomers(user.role)) redirect("/customers");
}

export async function updateCustomerAction(input: {
  customerId: string;
  name: string;
  phone: string;
  address: string;
}): Promise<CustomerActionResult> {
  await requireCustomerManager();
  try {
    await withCurrentOrganization((ctx) => updateCustomer(ctx, input));
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/customers");
  revalidatePath(`/customers/${input.customerId}`);
  // The customer's name rides on every Order and Parcel that shows them.
  revalidatePath("/orders", "layout");
  revalidatePath("/parcels");
  return {};
}

export async function deleteCustomerAction(customerId: string): Promise<CustomerActionResult> {
  await requireCustomerManager();
  try {
    await withCurrentOrganization((ctx) => deleteCustomer(ctx, { customerId }));
  } catch (error) {
    if (error instanceof ServiceError) return { error: error.message };
    throw error;
  }
  revalidatePath("/customers");
  redirect("/customers?deleted=1");
}
