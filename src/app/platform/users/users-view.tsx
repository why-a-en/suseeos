"use client";

import { useMemo, useState, useTransition } from "react";
import { toast } from "sonner";
import { Screen, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetBody,
  SheetFooter,
} from "@/components/ui/sheet";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/icon";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";
import { SuspendedBadge } from "../_components/store-bits";
import type { PlatformUserRow } from "@/services/platform";
import type { AppRole } from "@/services/types";
import { DataViews, ViewToggle, useListView, type Column } from "@/components/ui/data-views";
import { resetOperatorPasswordAction } from "../actions";

const ROLE_LABELS = {
  admin: "Admin",
  support_agent: "Support",
  supplier: "Supplier",
} as const;

type RoleFilter = "all" | AppRole;

const ROLE_SEGMENTS: { value: RoleFilter; label: string }[] = [
  { value: "all", label: "All" },
  { value: "admin", label: "Admins" },
  { value: "support_agent", label: "Support" },
  { value: "supplier", label: "Suppliers" },
];

function matches(user: PlatformUserRow, q: string): boolean {
  if (!q) return true;
  const haystack = [user.name, user.email, ...user.memberships.map((m) => m.storeName)].join(" ");
  return haystack.toLowerCase().includes(q);
}

function UserAvatar({ user }: { user: PlatformUserRow }) {
  return (
    <span
      aria-hidden
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full font-ui text-small-strong",
        user.isOperator ? "bg-surface-invert text-text-invert" : "bg-surface-raised text-text-body",
      )}
    >
      {initials(user.name)}
    </span>
  );
}

function storesLine(user: PlatformUserRow): string {
  if (user.isOperator) return "Operator";
  if (user.memberships.length === 0) return "No Stores";
  return user.memberships.map((m) => `${m.storeName} · ${ROLE_LABELS[m.role]}`).join(", ");
}

// Tablet table and cards (DataViews). Operators first, as on the phone.
function userColumns(currentUserId: string): Column<PlatformUserRow>[] {
  return [
    {
      key: "name",
      header: "User",
      cell: (u) => (
        <span className="flex items-center gap-3">
          <UserAvatar user={u} />
          <span className="font-ui text-body-strong text-text-strong">{u.name}</span>
          {u.id === currentUserId ? <Badge tone="accent">You</Badge> : null}
        </span>
      ),
    },
    { key: "email", header: "Email", className: "max-w-0 w-1/4", cell: (u) => <span className="block truncate text-text-muted">{u.email}</span> },
    { key: "stores", header: "Stores", className: "w-1/3 max-w-0", cell: (u) => <span className="block truncate">{storesLine(u)}</span> },
    {
      key: "state",
      header: "State",
      cell: (u) => (u.memberships.some((m) => m.memberStatus === "suspended") ? <SuspendedBadge /> : <span className="text-text-faint">Active</span>),
    },
  ];
}

function UserCard({ user, isYou }: { user: PlatformUserRow; isYou: boolean }) {
  const suspended = user.memberships.some((m) => m.memberStatus === "suspended");
  return (
    <>
      <span className="flex items-center gap-3">
        <UserAvatar user={user} />
        <span className="min-w-0 flex-1">
          <span className="block truncate font-ui text-body-strong text-text-strong">{user.name}</span>
          <span className="block truncate font-ui text-small text-text-faint">{user.email}</span>
        </span>
        {isYou ? <Badge tone="accent">You</Badge> : suspended ? <SuspendedBadge /> : null}
      </span>
      <span className="line-clamp-2 border-t border-line-hairline pt-2.5 font-ui text-small text-text-body">{storesLine(user)}</span>
    </>
  );
}

export function UsersView({
  users,
  currentUserId,
}: {
  users: PlatformUserRow[];
  /** So the sheet can hide "Reset password" on the viewer's own row — that
   *  button is for resetting a *fellow* operator (docs/adr/0007), never a
   *  self-service path. */
  currentUserId: string;
}) {
  const [selected, setSelected] = useState<PlatformUserRow | null>(null);
  const [query, setQuery] = useState("");
  const [role, setRole] = useState<RoleFilter>("all");
  const [view, setView] = useListView("platform-users");

  // Operators first and apart: they're colleagues, not clients, and have no
  // Store to show — mixed into the client list they read as data errors.
  // A role filter is a tenant-role filter, so it hides them entirely.
  const { operators, tenants } = useMemo(() => {
    const q = query.trim().toLowerCase();
    const hits = users.filter((user) => {
      if (!matches(user, q)) return false;
      if (role !== "all" && !user.memberships.some((m) => m.role === role)) return false;
      return true;
    });
    return { operators: hits.filter((u) => u.isOperator), tenants: hits.filter((u) => !u.isOperator) };
  }, [users, query, role]);

  const tenantTotal = users.filter((u) => !u.isOperator).length;
  const filtering = query.trim() !== "" || role !== "all";

  const emptyState = <EmptyState icon="search" title="No matching users." body="Try a different search or filter." />;

  return (
    <Screen wide>
      <TopBar backHref="/platform" title="Users" eyebrow="Operator" right={<ViewToggle value={view} onChange={setView} />} />
      <Toolbar className="pb-2">
        <SearchField
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          onClear={() => setQuery("")}
          placeholder="Search name, email or Store"
        />
      </Toolbar>
      <Toolbar className="pt-0">
        <SegmentedControl options={ROLE_SEGMENTS} value={role} onChange={setRole} />
      </Toolbar>
      <DataViews
        rows={[...operators, ...tenants]}
        rowKey={(u) => u.id}
        onSelect={setSelected}
        rowLabel={(u) => u.name}
        columns={userColumns(currentUserId)}
        card={(u) => <UserCard user={u} isYou={u.id === currentUserId} />}
        view={view}
        noun="users"
        resetKey={`${query}|${role}`}
        empty={emptyState}
        phone={
          <>
            {operators.length === 0 && tenants.length === 0 ? (
              emptyState
            ) : (
              <div className="pb-8">
                {operators.length > 0 && (
                  <>
                    <SectionHeader right={`${operators.length}`}>Operators</SectionHeader>
                    {operators.map((user) => (
                      <UserRow
                        key={user.id}
                        user={user}
                        isYou={user.id === currentUserId}
                        onSelect={() => setSelected(user)}
                      />
                    ))}
                  </>
                )}
                {tenants.length > 0 && (
                  <>
                    <SectionHeader
                      className={cn(operators.length > 0 && "mt-3")}
                      right={filtering ? `${tenants.length} of ${tenantTotal}` : `${tenantTotal}`}
                    >
                      Store users
                    </SectionHeader>
                    {tenants.map((user) => (
                      <UserRow key={user.id} user={user} isYou={false} onSelect={() => setSelected(user)} />
                    ))}
                  </>
                )}
              </div>
            )}
          </>
        }
      />

      <UserSheet user={selected} currentUserId={currentUserId} onClose={() => setSelected(null)} />
    </Screen>
  );
}

function UserRow({ user, isYou, onSelect }: { user: PlatformUserRow; isYou: boolean; onSelect: () => void }) {
  const suspended = user.memberships.some((m) => m.memberStatus === "suspended");
  return (
    <Row onClick={onSelect} className="items-start">
      <UserAvatar user={user} />
      <div className="flex min-w-0 flex-1 flex-col">
        <span className="flex items-center gap-2">
          <span className="truncate">{user.name}</span>
          {isYou && <Badge tone="accent">You</Badge>}
        </span>
        <span className="truncate font-ui text-small text-text-faint">{user.email}</span>
        {!user.isOperator && (
          <span className="flex flex-wrap gap-1.5 pt-1.5">
            {user.memberships.length === 0 ? (
              <span className="font-ui text-small text-text-faint">No Stores</span>
            ) : (
              user.memberships.map((m) => (
                <span
                  key={m.storeSlug}
                  className="rounded-full border border-line-hairline bg-surface-card px-2 py-0.5 font-ui text-small text-text-body"
                >
                  {m.storeName} · {ROLE_LABELS[m.role]}
                </span>
              ))
            )}
            {suspended && <SuspendedBadge />}
          </span>
        )}
      </div>
      <Icon name="chevron-right" size={16} className="mt-2.5 shrink-0 text-text-faint" />
    </Row>
  );
}

function UserSheet({
  user,
  currentUserId,
  onClose,
}: {
  user: PlatformUserRow | null;
  currentUserId: string;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const canResetOperator = user !== null && user.isOperator && user.id !== currentUserId;

  return (
    <Sheet open={user !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {user && (
          <>
            <SheetHeader title={user.name} />
            <SheetBody className="grid gap-4">
              <p className="font-ui text-small text-text-faint">{user.email}</p>

              <div className="grid gap-2">
                <span className="font-mono text-label tracking-label uppercase text-text-faint">
                  Memberships
                </span>
                {user.isOperator ? (
                  <p className="font-ui text-small text-text-body">
                    Platform operator — no tenant Store.
                  </p>
                ) : user.memberships.length === 0 ? (
                  <p className="font-ui text-small text-text-body">None.</p>
                ) : (
                  user.memberships.map((m) => (
                    <div
                      key={m.storeSlug}
                      className="flex items-center justify-between gap-2 rounded-md border border-line-hairline bg-surface-card px-3 py-2"
                    >
                      <div className="min-w-0">
                        <div className="truncate font-ui text-small-strong text-text-strong">
                          {m.storeName}
                        </div>
                        <div className="font-ui text-small text-text-faint">
                          {ROLE_LABELS[m.role]}
                          {m.memberStatus === "suspended" && " · suspended"}
                          {m.storeStatus === "suspended" && " · Store suspended"}
                        </div>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </SheetBody>
            {/* The only action here is resetting a *fellow* operator's
                password. A tenant user's password is their Store Admin's
                to reset, and your own operator row gets nothing: nothing
                here acts on yourself (docs/adr/0007-platform-admin-role.md). */}
            {canResetOperator && (
              <SheetFooter>
                <Button
                  full
                  variant="secondary"
                  icon="lock"
                  disabled={pending}
                  onClick={() =>
                    startTransition(async () => {
                      const result = await resetOperatorPasswordAction(user.id);
                      if (result.error) {
                        toast.error(result.error);
                        return;
                      }
                      toast.success(`Password reset — emailed to ${result.emailedTo}.`);
                      onClose();
                    })
                  }
                >
                  {pending ? "Resetting…" : "Reset password"}
                </Button>
              </SheetFooter>
            )}
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
