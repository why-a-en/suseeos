import { asc, eq } from "drizzle-orm";
import { requireUser } from "@/lib/auth";
import { withCurrentOrganization } from "@/lib/tenancy";
import { customers } from "@/db/schema";
import { canManageCustomers } from "@/services/customers";
import { CustomersView } from "../customers-view";

export default async function CustomersPage() {
  const user = await requireUser();
  const rows = await withCurrentOrganization(({ organizationId, tx }) =>
    tx
      .select({ id: customers.id, name: customers.name, phone: customers.phone, address: customers.address })
      .from(customers)
      .where(eq(customers.organizationId, organizationId))
      .orderBy(asc(customers.name)),
  );

  return <CustomersView customers={rows} canManage={canManageCustomers(user.role)} />;
}
