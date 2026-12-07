import { notFound, redirect } from "next/navigation";
import { and, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { isUuid } from "@/lib/uuid";
import { customers } from "@/db/schema";
import { canManageCustomers } from "@/services/customers";
import { CustomerDetailView } from "./customer-detail-view";

export default async function CustomerDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await requireUser();
  // Suppliers get the read-only list; this screen is all edit and delete.
  if (!canManageCustomers(user.role)) redirect("/customers");

  const { id } = await params;
  if (!isUuid(id)) notFound();
  const customer = await withCurrentOrganization(async ({ organizationId, tx }) => {
    const [row] = await tx
      .select({ id: customers.id, name: customers.name, phone: customers.phone, address: customers.address })
      .from(customers)
      .where(and(eq(customers.id, id), eq(customers.organizationId, organizationId)))
      .limit(1);
    return row ?? null;
  });

  if (!customer) notFound();
  return <CustomerDetailView customer={customer} />;
}
