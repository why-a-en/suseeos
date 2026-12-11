"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { ToastFromQuery } from "@/components/toast-from-query";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetFooter,
} from "@/components/ui/sheet";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";
import { useEmailCheck } from "@/lib/use-email-check";
import type { StoreSummary } from "@/services/platform";
import { InviteBadge, StoreMonogram, SuspendedBadge, formatShortDate, plural } from "../_components/store-bits";
import { canInvite, InviteeStatusLine } from "@/components/invitee-status";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";
import { checkAdminEmailAction, createStoreAction } from "./actions";

type StatusFilter = "all" | "active" | "suspended";

function StoreState({ store }: { store: StoreSummary }) {
  if (store.status === "suspended") return <SuspendedBadge />;
  if (store.memberCount === 0 && store.pendingInvitations > 0) return <InviteBadge />;
  return <span className="text-text-faint">Active</span>;
}

// Tablet table and cards (DataViews).
const COLUMNS: Column<StoreSummary>[] = [
  {
    key: "name",
    header: "Store",
    cell: (s) => (
      <span className="flex items-center gap-3">
        <StoreMonogram name={s.name} />
        <span className="font-ui text-body-strong text-text-strong">{s.name}</span>
      </span>
    ),
  },
  { key: "slug", header: "Slug", className: "hidden lg:table-cell", cell: (s) => <code className="font-mono text-code text-text-muted">{s.slug}</code> },
  { key: "members", header: "Members", cell: (s) => <span className="[font-variant-numeric:tabular-nums]">{s.memberCount}</span> },
  { key: "invites", header: "Pending invites", cell: (s) => <span className="[font-variant-numeric:tabular-nums]">{s.pendingInvitations}</span> },
  { key: "created", header: "Created", cell: (s) => <span className="text-text-muted">{formatShortDate(s.createdAt)}</span> },
  { key: "state", header: "State", cell: (s) => <StoreState store={s} /> },
];

function StoreCard({ store }: { store: StoreSummary }) {
  return (
    <>
      <span className="flex items-center gap-3">
        <StoreMonogram name={store.name} />
        <span className="min-w-0 flex-1 truncate font-ui text-body-strong text-text-strong">{store.name}</span>
        <StoreState store={store} />
      </span>
      <span className="grid grid-cols-2 gap-2 border-t border-line-hairline pt-2.5">
        <span className="flex flex-col">
          <span className="font-mono text-label tracking-label text-text-faint uppercase">Members</span>
          <span className="font-display text-display-sm text-text-strong [font-variant-numeric:tabular-nums]">{store.memberCount}</span>
        </span>
        <span className="flex flex-col">
          <span className="font-mono text-label tracking-label text-text-faint uppercase">Invites</span>
          <span className="font-display text-display-sm text-text-strong [font-variant-numeric:tabular-nums]">{store.pendingInvitations}</span>
        </span>
      </span>
      <span className="font-ui text-small text-text-faint">Created {formatShortDate(store.createdAt)}</span>
    </>
  );
}

export function StoresView({
  stores,
  startCreating = false,
}: {
  stores: StoreSummary[];
  /** True when arriving from Home's "New Store" shortcut (`?new=1`). */
  startCreating?: boolean;
}) {
  const [creating, setCreating] = useState(startCreating);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<StatusFilter>("all");
  const [view, setView] = useListView("platform-stores");

  const suspendedCount = stores.filter((s) => s.status === "suspended").length;
  const segments: { value: StatusFilter; label: string }[] = [
    { value: "all", label: `All ${stores.length}` },
    { value: "active", label: `Active ${stores.length - suspendedCount}` },
    { value: "suspended", label: `Suspended ${suspendedCount}` },
  ];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stores.filter((s) => {
      if (status !== "all" && s.status !== status) return false;
      if (q && !`${s.name} ${s.slug}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stores, query, status]);

  const filtering = query.trim() !== "" || status !== "all";

  const emptyState =
    stores.length === 0 ? (
      <EmptyState
        icon="store"
        title="No Stores yet."
        body="Tap + to create one — it provisions the Store and invites its first Admin."
      />
    ) : (
      <EmptyState icon="search" title="No matching Stores." body="Try a different search or filter." />
    );

  return (
    <Screen wide>
      <ToastFromQuery param="storeDeleted" message="Store deleted." />
      <TopBar
        backHref="/platform"
        title="Stores"
        eyebrow="Operator"
        right={
          <>
            <ViewToggle value={view} onChange={setView} />
            <IconButton icon="plus" label="New Store" variant="solid" onClick={() => setCreating(true)} />
          </>
        }
      />
      <Toolbar className="pb-2">
        <SearchField
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onClear={() => setQuery("")}
          placeholder="Search name or slug"
        />
      </Toolbar>
      <Toolbar className="pt-0">
        <SegmentedControl options={segments} value={status} onChange={setStatus} />
      </Toolbar>
      <DataViews
        rows={filtered}
        rowKey={(s) => s.id}
        rowHref={(s) => `/platform/stores/${s.id}`}
        rowLabel={(s) => s.name}
        columns={COLUMNS}
        card={(s) => <StoreCard store={s} />}
        view={view}
        noun="stores"
        resetKey={`${query}|${status}`}
        empty={emptyState}
        phone={
          <>
            <SectionHeader right={filtering ? `${filtered.length} of ${stores.length}` : `${stores.length}`}>
              {filtering ? "Matching" : "Newest first"}
            </SectionHeader>

            {filtered.length === 0 ? (
              emptyState
            ) : (
              <div className="pb-8">
                {filtered.map((store) => (
                  <Row key={store.id} href={`/platform/stores/${store.id}`}>
                    <StoreMonogram name={store.name} />
                    <div className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate">{store.name}</span>
                      <span className="truncate font-ui text-small text-text-faint">
                        {plural(store.memberCount, "member")} · {formatShortDate(store.createdAt)}
                      </span>
                    </div>
                    <div className="flex shrink-0 items-center gap-2">
                      {store.status === "suspended" ? (
                        <SuspendedBadge />
                      ) : store.memberCount === 0 && store.pendingInvitations > 0 ? (
                        <InviteBadge />
                      ) : null}
                      <Icon name="chevron-right" size={16} className="text-text-faint" />
                    </div>
                  </Row>
                ))}
              </div>
            )}
          </>
        }
      />

      <NewStoreSheet open={creating} onOpenChange={setCreating} />
    </Screen>
  );
}

function NewStoreSheet({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      {/* Fresh form (and fresh useActionState) on every open, so a previous
          submit's result is never still on screen. */}
      <SheetContent>{open && <NewStoreForm onDone={() => onOpenChange(false)} />}</SheetContent>
    </Sheet>
  );
}

function NewStoreForm({ onDone }: { onDone: () => void }) {
  const [state, formAction, pending] = useActionState(createStoreAction, undefined);
  const emailCheck = useEmailCheck(checkAdminEmailAction);
  // Only once the check has answered for the address in the field.
  const invitee = emailCheck.status === "valid" ? emailCheck.result?.invitee : undefined;
  const sendable = invitee !== undefined && canInvite(invitee);

  // On success the sheet stays open on a confirmation — an invitation link
  // has been emailed; nothing about the Admin exists yet beyond that.
  if (state?.invitedEmail) {
    return (
      <>
        <SheetHeader title="Store created" />
        <SheetBody>
          <div className="grid gap-3">
            <p className="font-ui text-small text-text-body">
              Slug <code className="font-mono text-code">{state.slug}</code>. We&apos;ve sent an
              invitation to <span className="font-medium">{state.invitedEmail}</span>.
            </p>
            <p className="font-ui text-small text-text-faint">
              {state.hasAccount
                ? "They already use SuSeeOS, so they'll sign in with their existing password on accept, then land straight in."
                : "They'll set their own name and password on accept, then land straight in — no setup left for them to do."}
            </p>
          </div>
        </SheetBody>
        <SheetFooter className="grid gap-2">
          {state.storeId ? (
            <Button full asChild>
              <Link href={`/platform/stores/${state.storeId}`}>Open Store</Link>
            </Button>
          ) : null}
          <Button full variant="secondary" onClick={onDone}>
            Done
          </Button>
        </SheetFooter>
      </>
    );
  }

  return (
    <>
      <SheetHeader title="New Store" />
      <form action={formAction}>
        <SheetBody className="grid gap-4">
          <Field label="Store name" required hint="The slug is derived from this.">
            <Input name="storeName" autoComplete="off" placeholder="Acme Resale" />
          </Field>
          <Field
            label="First Admin — email"
            required
            hint={emailCheck.status === "checking" ? "Checking…" : undefined}
            error={emailCheck.status === "invalid" ? emailCheck.error : undefined}
          >
            <Input
              name="adminEmail"
              type="email"
              autoComplete="off"
              icon="at-sign"
              placeholder="name@example.com"
              value={emailCheck.value}
              onChange={(e) => emailCheck.setValue(e.target.value)}
              invalid={emailCheck.status === "invalid" || (invitee !== undefined && !sendable)}
              className={cn(emailCheck.status === "checking" && "ds-working")}
            />
            {invitee && <InviteeStatusLine status={invitee} newStore />}
          </Field>
          {state?.error && <p className="font-ui text-small text-danger">{state.error}</p>}
        </SheetBody>
        <SheetFooter>
          {/* Can't submit an address that hasn't cleared the live check —
              "checking" and "invalid" both block, same as an empty
              required field already would. */}
          <Button full type="submit" disabled={pending || !sendable}>
            {pending ? "Creating…" : "Create Store"}
          </Button>
        </SheetFooter>
      </form>
    </>
  );
}
