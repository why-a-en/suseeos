"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Screen, ScrollBody, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { SearchField } from "@/components/ui/search-field";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Row } from "@/components/ui/row";
import { Button } from "@/components/ui/button";
import { EmptyState } from "@/components/ui/empty-state";
import { SheetHeader, SheetBody, SheetFooter } from "@/components/ui/sheet";
import { SideSheet } from "@/components/ui/side-sheet";
import { Pagination } from "@/components/ui/pagination";
import { Badge } from "@/components/ui/badge";
import { Icon } from "@/components/icon";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";
import { StoreMonogram, SuspendedBadge, formatDate, plural } from "../_components/store-bits";
import { usePaged } from "../_components/use-paged";
import {
  Identity,
  OpenHint,
  ROW_HIT,
  ROW_LINK,
  Td,
  Th,
  WebHeader,
  WebPage,
  WebTable,
  WebToolbar,
} from "../_components/web";
import type { PlatformUserRow } from "@/services/platform";
import type { AppRole } from "@/services/types";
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

  // Operators lead, same as the phone list.
  const listed = useMemo(() => [...operators, ...tenants], [operators, tenants]);
  const { rows, pagination, reset } = usePaged(listed);

  function search(next: string) {
    setQuery(next);
    reset();
  }
  function filter(next: RoleFilter) {
    setRole(next);
    reset();
  }

  return (
    <>
    <WebPage panelOpen={selected !== null}>
      <WebHeader
        title="Users"
        sub={`${plural(tenantTotal, "Store user")}, ${plural(users.length - tenantTotal, "operator")}`}
      />
      <WebToolbar>
        <div className="max-w-[380px] min-w-[240px] flex-1">
          <SearchField
            value={query}
            onChange={(e) => search(e.target.value)}
            onClear={() => search("")}
            placeholder="Search name, email or Store"
          />
        </div>
        <SegmentedControl className="w-auto [&>button]:flex-none" options={ROLE_SEGMENTS} value={role} onChange={filter} />
      </WebToolbar>
      {listed.length === 0 ? (
        <EmptyState icon="search" title="No matching users." body="Try a different search or filter." />
      ) : (
        <>
          <WebTable>
            <thead>
              <tr>
                <Th className="w-[37%]">Person</Th>
                <Th className="w-[18%]">Role</Th>
                <Th className="w-[27%]">Store</Th>
                <Th className="w-[18%]">Joined</Th>
              </tr>
            </thead>
            <tbody>
              {rows.map((user) => (
                <UserTableRow
                  key={user.id}
                  user={user}
                  isYou={user.id === currentUserId}
                  isOpen={user.id === selected?.id}
                  onSelect={() => setSelected(user)}
                />
              ))}
            </tbody>
          </WebTable>
          <Pagination {...pagination} />
        </>
      )}
    </WebPage>
    <Screen className="md:hidden">
      <TopBar backHref="/platform" title="Users" eyebrow="Operator" />
      <Toolbar className="pb-2">
        <SearchField
          value={query}
          onChange={(e) => search(e.target.value)}
          onClear={() => search("")}
          placeholder="Search name, email or Store"
        />
      </Toolbar>
      <Toolbar className="pt-0">
        <SegmentedControl options={ROLE_SEGMENTS} value={role} onChange={filter} />
      </Toolbar>
      <ScrollBody>
        {operators.length === 0 && tenants.length === 0 ? (
          <EmptyState icon="search" title="No matching users." body="Try a different search or filter." />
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
      </ScrollBody>
    </Screen>
    <UserSheet user={selected} currentUserId={currentUserId} onClose={() => setSelected(null)} />
    </>
  );
}

function UserTableRow({
  user,
  isYou,
  isOpen,
  onSelect,
}: {
  user: PlatformUserRow;
  isYou: boolean;
  isOpen: boolean;
  onSelect: () => void;
}) {
  const roles = [...new Set(user.memberships.map((m) => m.role))];
  return (
    <tr className={cn(ROW_LINK, isOpen && "bg-surface-hover")}>
      <Td>
        <Identity
          mark={<UserMark user={user} />}
          name={
            <button type="button" aria-pressed={isOpen} onClick={onSelect} className={cn(ROW_HIT, "cursor-pointer")}>
              {user.name}
            </button>
          }
          sub={user.email}
        />
      </Td>
      <Td>
        <span className="flex flex-wrap gap-1.5">
          {user.isOperator ? (
            <Badge>Operator</Badge>
          ) : (
            roles.map((r) => (
              <Badge key={r} tone="quiet">
                {ROLE_LABELS[r]}
              </Badge>
            ))
          )}
          {isYou && <Badge tone="accent">You</Badge>}
        </span>
      </Td>
      <Td>
        {user.memberships.length === 0 ? (
          <span className="text-text-faint">No Store</span>
        ) : (
          user.memberships.map((m) => (
            <div key={m.storeId}>
              {m.storeName}
              {(m.memberStatus === "suspended" || m.storeStatus === "suspended") && (
                <div className="font-ui text-small text-text-faint">
                  {m.memberStatus === "suspended" ? "Suspended" : "Store suspended"}
                </div>
              )}
            </div>
          ))
        )}
      </Td>
      <Td className="whitespace-nowrap">{formatDate(user.createdAt)}</Td>
    </tr>
  );
}

function UserMark({ user }: { user: PlatformUserRow }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex size-9 shrink-0 items-center justify-center rounded-full font-ui text-small-strong",
        user.isOperator ? "bg-surface-invert text-text-invert" : "bg-surface-raised text-text-body",
      )}
    >
      {initials(user.name)}
    </span>
  );
}

function UserRow({ user, isYou, onSelect }: { user: PlatformUserRow; isYou: boolean; onSelect: () => void }) {
  const suspended = user.memberships.some((m) => m.memberStatus === "suspended");
  return (
    <Row onClick={onSelect} className="items-start">
      <UserMark user={user} />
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
    <SideSheet open={user !== null} onOpenChange={(open) => !open && onClose()}>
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
                    <Link
                      key={m.storeSlug}
                      href={`/platform/stores/${m.storeId}`}
                      className="ds-nav-link flex items-center gap-3 rounded-md border border-line-hairline bg-surface-card px-3 py-2 transition-colors duration-fast ease-standard hover:bg-surface-hover active:bg-surface-hover focus-visible:shadow-[var(--focus-ring)] focus-visible:outline-none"
                    >
                      <StoreMonogram name={m.storeName} />
                      <div className="min-w-0 flex-1">
                        <div className="truncate font-ui text-small-strong text-text-strong">
                          {m.storeName}
                        </div>
                        <div className="font-ui text-small text-text-faint">
                          {ROLE_LABELS[m.role]}
                          {m.memberStatus === "suspended" && " · suspended"}
                          {m.storeStatus === "suspended" && " · Store suspended"}
                        </div>
                      </div>
                      <OpenHint />
                    </Link>
                  ))
                )}
              </div>

              <div className="grid gap-2">
                <span className="font-mono text-label tracking-label uppercase text-text-faint">Account</span>
                <p className="font-ui text-small text-text-body">
                  Joined {formatDate(user.createdAt)}.
                  {user.memberships.length > 0 && " Password resets are done by their Store's Admin."}
                </p>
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
    </SideSheet>
  );
}
