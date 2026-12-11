"use client";

import { useActionState, useMemo, useState } from "react";
import Link from "next/link";
import { ToastFromQuery } from "@/components/toast-from-query";
import { Screen, ScrollBody, Toolbar } from "@/components/ui/screen";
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
import { SheetHeader, SheetBody, SheetFooter } from "@/components/ui/sheet";
import { SideSheet } from "@/components/ui/side-sheet";
import { Pagination } from "@/components/ui/pagination";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";
import { useEmailCheck } from "@/lib/use-email-check";
import type { StoreSummary } from "@/services/platform";
import { InviteBadge, StoreMonogram, SuspendedBadge, formatDate, formatShortDate, plural } from "../_components/store-bits";
import { attentionKind } from "../_components/attention";
import { StoreAdmin, StoreStatus } from "../_components/store-cells";
import { usePaged } from "../_components/use-paged";
import {
  Identity,
  ROW_HIT,
  ROW_LINK,
  StoreLink,
  Td,
  Th,
  WebHeader,
  WebPage,
  WebTable,
  WebToolbar,
} from "../_components/web";
import { canInvite, InviteeStatusLine } from "@/components/invitee-status";
import { checkAdminEmailAction, createStoreAction } from "./actions";

/** "active" is the phone's filter, "attention" the web layout's. */
type StatusFilter = "all" | "active" | "attention" | "suspended";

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

  const suspendedCount = stores.filter((s) => s.status === "suspended").length;
  const segments: { value: StatusFilter; label: string }[] = [
    { value: "all", label: `All ${stores.length}` },
    { value: "active", label: `Active ${stores.length - suspendedCount}` },
    { value: "suspended", label: `Suspended ${suspendedCount}` },
  ];

  const webSegments: { value: StatusFilter; label: string }[] = [
    segments[0],
    { value: "attention", label: `Needs attention ${stores.filter(attentionKind).length}` },
    segments[2],
  ];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return stores.filter((s) => {
      if (status === "attention") {
        if (!attentionKind(s)) return false;
      } else if (status !== "all" && s.status !== status) return false;
      const admin = s.admin ? `${s.admin.name} ${s.admin.email}` : (s.adminInvite?.email ?? "");
      if (q && !`${s.name} ${s.slug} ${admin}`.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [stores, query, status]);

  const filtering = query.trim() !== "" || status !== "all";

  const { rows, pagination, reset } = usePaged(filtered);
  const people = stores.reduce((n, s) => n + s.memberCount, 0);

  function search(next: string) {
    setQuery(next);
    reset();
  }
  function filter(next: StatusFilter) {
    setStatus(next);
    reset();
  }

  return (
    <>
    <WebPage panelOpen={creating}>
      <WebHeader
        title="Stores"
        sub={`${plural(stores.length, "Store")}, ${plural(people, "member")}`}
        action={
          creating ? null : (
            <Button icon="plus" onClick={() => setCreating(true)}>
              New Store
            </Button>
          )
        }
      />
      <WebToolbar>
        <div className="max-w-[380px] min-w-[240px] flex-1">
          <SearchField
            value={query}
            onChange={(e) => search(e.target.value)}
            onClear={() => search("")}
            placeholder="Search Store or Admin"
          />
        </div>
        <SegmentedControl className="w-auto [&>button]:flex-none" options={webSegments} value={status} onChange={filter} />
      </WebToolbar>
      {filtered.length === 0 ? (
        <EmptyState
          icon={stores.length === 0 ? "store" : "search"}
          title={stores.length === 0 ? "No Stores yet." : "No matching Stores."}
          body={
            stores.length === 0
              ? "New Store creates one and invites its first Admin."
              : "Try a different search or filter."
          }
        />
      ) : (
        <>
          <WebTable>
            <thead>
              <tr>
                <Th className="w-[30%]">Store</Th>
                <Th className="w-[23%]">Status</Th>
                <Th className="w-[33%]">Admin</Th>
                <Th className="w-[1%]">Members</Th>
                <Th className={cn("hidden lg:table-cell", creating && "lg:hidden")}>Created</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((store) => (
                <tr key={store.id} className={ROW_LINK}>
                  <Td>
                    <Identity
                      mark={<StoreMonogram name={store.name} />}
                      name={<StoreLink id={store.id} name={store.name} className={ROW_HIT} />}
                      sub={store.slug}
                    />
                  </Td>
                  <Td>
                    <StoreStatus store={store} />
                  </Td>
                  <Td>
                    <StoreAdmin store={store} />
                  </Td>
                  <Td className="[font-variant-numeric:tabular-nums]">{store.memberCount}</Td>
                  <Td className={cn("hidden whitespace-nowrap lg:table-cell", creating && "lg:hidden")}>
                    {formatDate(store.createdAt)}
                  </Td>
                </tr>
              ))}
            </tbody>
          </WebTable>
          <Pagination {...pagination} />
        </>
      )}
    </WebPage>
    <Screen className="md:hidden">
      <ToastFromQuery param="storeDeleted" message="Store deleted." />
      <TopBar
        backHref="/platform"
        title="Stores"
        eyebrow="Operator"
        right={<IconButton icon="plus" label="New Store" variant="solid" onClick={() => setCreating(true)} />}
      />
      <Toolbar className="pb-2">
        <SearchField
          value={query}
          onChange={(e) => search(e.target.value)}
          onClear={() => search("")}
          placeholder="Search name or slug"
        />
      </Toolbar>
      <Toolbar className="pt-0">
        <SegmentedControl options={segments} value={status} onChange={filter} />
      </Toolbar>
      <ScrollBody>
        <SectionHeader right={filtering ? `${filtered.length} of ${stores.length}` : `${stores.length}`}>
          {filtering ? "Matching" : "Newest first"}
        </SectionHeader>

        {stores.length === 0 ? (
          <EmptyState
            icon="store"
            title="No Stores yet."
            body="Tap + to create one — it provisions the Store and invites its first Admin."
          />
        ) : filtered.length === 0 ? (
          <EmptyState icon="search" title="No matching Stores." body="Try a different search or filter." />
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
      </ScrollBody>
    </Screen>
    <NewStoreSheet open={creating} onOpenChange={setCreating} />
    </>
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
    <SideSheet open={open} onOpenChange={onOpenChange}>
      {/* Fresh form (and fresh useActionState) on every open, so a previous
          submit's result is never still on screen. */}
      {open && <NewStoreForm onDone={() => onOpenChange(false)} />}
    </SideSheet>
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
      <form action={formAction} className="md:flex md:min-h-0 md:flex-1 md:flex-col">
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
