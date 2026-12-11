"use client";

import { useState } from "react";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { IconButton } from "@/components/ui/icon-button";
import { SearchField } from "@/components/ui/search-field";
import { CustomerRow } from "@/components/ui/customer-row";
import { EmptyState } from "@/components/ui/empty-state";
import { ToastFromQuery } from "@/components/toast-from-query";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";
import { initials } from "@/lib/initials";

export interface CustomerRowData {
  id: string;
  name: string;
  phone: string;
  address: string | null;
}

function Avatar({ name }: { name: string }) {
  return (
    <span
      aria-hidden="true"
      className="flex size-[34px] shrink-0 items-center justify-center rounded-full bg-accent-wash font-mono text-label tracking-[0.04em] text-accent-text"
    >
      {initials(name)}
    </span>
  );
}

// Tablet table and cards (DataViews).
const COLUMNS: Column<CustomerRowData>[] = [
  {
    key: "name",
    header: "Customer",
    cell: (c) => (
      <span className="flex items-center gap-3">
        <Avatar name={c.name} />
        <span className="font-ui text-body-strong text-text-strong">{c.name}</span>
      </span>
    ),
  },
  { key: "phone", header: "Phone", cell: (c) => <span className="[font-variant-numeric:tabular-nums]">{c.phone}</span> },
  {
    key: "address",
    header: "Address",
    // max-w-0 + a share of the width lets a long address truncate instead
    // of stretching the table.
    className: "w-1/2 max-w-0",
    cell: (c) => <span className="block truncate text-text-muted">{c.address ?? "—"}</span>,
  },
];

function CustomerCard({ customer }: { customer: CustomerRowData }) {
  return (
    <>
      <span className="flex min-w-0 items-center gap-3">
        <Avatar name={customer.name} />
        <span className="min-w-0 truncate font-display text-display-sm tracking-display text-text-strong">{customer.name}</span>
      </span>
      <span className="flex flex-col gap-1 border-t border-line-hairline pt-2.5 font-ui text-small">
        <span className="text-text-body [font-variant-numeric:tabular-nums]">{customer.phone}</span>
        <span className="line-clamp-2 text-text-faint">{customer.address ?? "No address"}</span>
      </span>
    </>
  );
}

/** The Customers list. Creating one is its own screen (/customers/new)
 *  rather than a Sheet over this list: every other "add" in the app lands
 *  on a page, so this one does too.
 *
 *  Rows open the Customer's edit screen only for `canManage` roles (Admin,
 *  Support Agent); for a Supplier the list stays read-only. */
export function CustomersView({ customers, canManage }: { customers: CustomerRowData[]; canManage: boolean }) {
  const [q, setQ] = useState("");
  const [view, setView] = useListView("customers");

  const query = q.toLowerCase();
  const filtered = customers.filter((c) => (c.name + c.phone).toLowerCase().includes(query));

  const emptyState = (
    <EmptyState
      icon="users"
      title={q ? "No match." : "No customers yet."}
      body={q ? "Nobody by that name or number." : "Add the first one to get started."}
    />
  );

  return (
    <Screen wide>
      <ToastFromQuery param="deleted" message="Customer deleted." />
      <TopBar
        backHref="/home"
        title="Customers"
        eyebrow={`${customers.length} customer${customers.length === 1 ? "" : "s"}`}
        right={
          <>
            <ViewToggle value={view} onChange={setView} />
            <IconButton icon="user-plus" label="Add customer" variant="solid" href="/customers/new" />
          </>
        }
      />
      <Toolbar>
        <SearchField value={q} onChange={(e) => setQ(e.target.value)} onClear={() => setQ("")} placeholder="Name or phone" />
      </Toolbar>
      <DataViews
        rows={filtered}
        rowKey={(c) => c.id}
        rowHref={canManage ? (c) => `/customers/${c.id}` : undefined}
        rowLabel={(c) => c.name}
        columns={COLUMNS}
        card={(c) => <CustomerCard customer={c} />}
        view={view}
        noun="customers"
        resetKey={q}
        empty={emptyState}
        phone={
          filtered.length === 0
            ? emptyState
            : filtered.map((c) => (
                <CustomerRow
                  key={c.id}
                  name={c.name}
                  phone={c.phone}
                  address={c.address}
                  href={canManage ? `/customers/${c.id}` : undefined}
                />
              ))
        }
      />
    </Screen>
  );
}
