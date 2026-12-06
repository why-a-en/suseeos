"use client";

import { useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { Row } from "@/components/ui/row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetBody,
} from "@/components/ui/sheet";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogBody,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { Icon } from "@/components/icon";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";
import type { StoreDetail } from "@/services/platform";
import {
  StoreMonogram,
  SuspendedBadge,
  formatDate,
  formatShortDate,
  inviteExpiry,
  plural,
} from "../../_components/store-bits";
import {
  cancelStoreInvitationAction,
  deleteStoreAction,
  resendStoreInvitationAction,
  setStoreStatusAction,
} from "../actions";

const ROLE_LABELS = {
  admin: "Admin",
  support_agent: "Support",
  supplier: "Supplier",
} as const;

type PendingInvitation = StoreDetail["pendingInvitations"][number];

export function StoreDetailView({ store }: { store: StoreDetail }) {
  const [pending, startTransition] = useTransition();
  const [selectedInvite, setSelectedInvite] = useState<PendingInvitation | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [confirmSuspend, setConfirmSuspend] = useState(false);
  const suspended = store.status === "suspended";

  function setStatus(next: "active" | "suspended") {
    setConfirmSuspend(false);
    startTransition(async () => {
      const result = await setStoreStatusAction(store.id, next);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(next === "active" ? `${store.name} restored.` : `${store.name} suspended.`);
    });
  }

  function handleDelete() {
    setConfirmDelete(false);
    startTransition(async () => {
      try {
        // Returns { error } if deleteStore rejected it; redirects to
        // /platform/stores on success, which throws — has to be let
        // through, not treated as the failure it otherwise looks like.
        const result = await deleteStoreAction(store.id);
        if (result.error) toast.error(result.error);
      } catch (e) {
        unstable_rethrow(e);
        toast.error(e instanceof Error ? e.message : "Couldn't delete that Store.");
      }
    });
  }

  return (
    <Screen>
      <TopBar backHref="/platform/stores" title={store.name} eyebrow="Store" />
      <ScrollBody>
        {/* Identity first — what this Store is and how big — with the
            levers that end it moved to the bottom, where destructive
            actions belong. */}
        <div className="mx-5 mt-4 overflow-hidden rounded-md border border-line-hairline bg-surface-card shadow-raised">
          <div className="flex items-center gap-3.5 p-4">
            <StoreMonogram name={store.name} size="lg" />
            <div className="min-w-0 flex-1">
              <div className="truncate font-ui text-title font-semibold text-text-strong">{store.name}</div>
              <code className="block truncate pt-0.5 font-mono text-code text-text-faint">{store.slug}</code>
            </div>
            {suspended ? <SuspendedBadge /> : <Badge>Active</Badge>}
          </div>
          <div className="grid grid-cols-3 border-t border-line-hairline">
            <Fact label="Members" value={String(store.members.length)} />
            <Fact label="Pending" value={String(store.pendingInvitations.length)} divided />
            <Fact label="Created" value={formatShortDate(store.createdAt)} divided />
          </div>
        </div>

        <SectionHeader className="mt-3" right={`${store.members.length}`}>
          Members
        </SectionHeader>
        {store.members.length === 0 ? (
          <p className="border-t border-line-hairline px-5 py-4 font-ui text-small text-text-faint">
            Nobody yet — the first Admin joins when they accept their invitation.
          </p>
        ) : (
          <div className="border-t border-line-hairline">
            {store.members.map((member) => (
              <Row key={member.userId}>
                <span className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-raised font-ui text-small-strong text-text-body">
                  {initials(member.name)}
                </span>
                <div className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate">{member.name}</span>
                  <span className="truncate font-ui text-small text-text-faint">
                    {member.email} · joined {formatShortDate(member.joinedAt)}
                  </span>
                </div>
                <div className="flex shrink-0 items-center gap-1.5">
                  {member.status === "suspended" && <SuspendedBadge />}
                  <Badge tone="quiet">{ROLE_LABELS[member.role]}</Badge>
                </div>
              </Row>
            ))}
          </div>
        )}

        {/* Hidden entirely once nobody's waiting — almost always just the
            first Admin's, until it's accepted. */}
        {store.pendingInvitations.length > 0 && (
          <>
            <SectionHeader className="mt-3" right={`${store.pendingInvitations.length}`}>
              Pending invitations
            </SectionHeader>
            <div className="border-t border-line-hairline">
              {store.pendingInvitations.map((invite) => (
                <Row key={invite.id} onClick={() => setSelectedInvite(invite)}>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-text-faint">
                    <Icon name="at-sign" size={16} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{invite.email}</span>
                    <span className="truncate font-ui text-small text-text-faint">
                      {ROLE_LABELS[invite.role]} · {inviteExpiry(invite.expiresAt)}
                    </span>
                  </div>
                  <Icon name="chevron-right" size={16} className="shrink-0 text-text-faint" />
                </Row>
              ))}
            </div>
          </>
        )}

        <SectionHeader className="mt-5">Danger zone</SectionHeader>
        <div className="mx-5 mb-8 overflow-hidden rounded-md border border-line-strong">
          {/* Suspension is the only lever over a client account (ADR-0002
              §8) — a suspended Store resolves to no session for every one
              of its members on their next request. So it asks first;
              restoring doesn't need to. */}
          <div className="flex items-center gap-3 border-b border-line-hairline px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className="font-ui text-body-strong text-text-strong">
                {suspended ? "Restore Store" : "Suspend Store"}
              </div>
              <p className="font-ui text-small text-text-faint">
                {suspended
                  ? "Members can sign in again straight away."
                  : `${plural(store.members.length, "member")} ${store.members.length === 1 ? "is" : "are"} signed out until you restore it.`}
              </p>
            </div>
            <Button
              size="sm"
              variant={suspended ? "primary" : "secondary"}
              disabled={pending}
              onClick={() => (suspended ? setStatus("active") : setConfirmSuspend(true))}
            >
              {suspended ? "Restore" : "Suspend"}
            </Button>
          </div>

          {/* The one exception to "suspension is the only lever" — safe only
              while nothing of record exists yet to lose. When it isn't, say
              why in prose rather than on a disabled button. */}
          <div className="flex items-center gap-3 px-4 py-3.5">
            <div className="min-w-0 flex-1">
              <div className={cn("font-ui text-body-strong", store.canDelete ? "text-text-strong" : "text-text-muted")}>
                Delete Store
              </div>
              <p className="font-ui text-small text-text-faint">
                {store.canDelete
                  ? "Removes the Store, its members and invitations. Can't be undone."
                  : (store.deleteBlockedReason ?? "Not available — this Store has data on record. Suspend it instead.")}
              </p>
            </div>
            <Button
              size="sm"
              variant="danger"
              disabled={pending || !store.canDelete}
              onClick={() => setConfirmDelete(true)}
            >
              Delete
            </Button>
          </div>
        </div>
      </ScrollBody>

      <InviteSheet
        storeId={store.id}
        invite={selectedInvite}
        onClose={() => setSelectedInvite(null)}
      />

      <AlertDialog open={confirmSuspend} onOpenChange={setConfirmSuspend}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Suspend {store.name}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              {plural(store.members.length, "member")} will be signed out on their next request and
              can&rsquo;t sign back in until you restore the Store. Nothing is deleted.
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            <Button full variant="danger" disabled={pending} onClick={() => setStatus("suspended")}>
              Suspend Store
            </Button>
            <AlertDialogCancel>Keep it active</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDelete} onOpenChange={setConfirmDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {store.name}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              The Store, its members, and its pending invitations go. This can&rsquo;t be undone.
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            <Button full variant="danger" disabled={pending} onClick={handleDelete}>
              Delete Store
            </Button>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </Screen>
  );
}

function Fact({ label, value, divided = false }: { label: string; value: string; divided?: boolean }) {
  return (
    <div className={cn("px-4 py-2.5", divided && "border-l border-line-hairline")}>
      <div className="font-ui text-title font-semibold text-text-strong [font-variant-numeric:tabular-nums]">{value}</div>
      <div className="pt-0.5 font-mono text-label tracking-label uppercase text-text-faint">{label}</div>
    </div>
  );
}

function InviteSheet({
  storeId,
  invite,
  onClose,
}: {
  storeId: string;
  invite: PendingInvitation | null;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();

  function resend() {
    if (!invite) return;
    startTransition(async () => {
      const result = await resendStoreInvitationAction(storeId, invite.id);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`Invitation resent to ${invite.email}.`);
      onClose();
    });
  }

  function cancel() {
    if (!invite) return;
    startTransition(async () => {
      const result = await cancelStoreInvitationAction(storeId, invite.id);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`Invitation to ${invite.email} cancelled.`);
      onClose();
    });
  }

  return (
    <Sheet open={invite !== null} onOpenChange={(open) => !open && onClose()}>
      <SheetContent>
        {invite && (
          <>
            <SheetHeader title={invite.email} eyebrow={`Invited as ${ROLE_LABELS[invite.role]}`} />
            <SheetBody className="grid gap-5">
              <p className="font-ui text-small text-text-faint">
                Expires {formatDate(invite.expiresAt)} ({inviteExpiry(invite.expiresAt).replace("expires ", "")}).
                Not yet accepted — nothing about this person exists
                beyond this invitation.
              </p>
              <div className="grid gap-3">
                <Button full variant="secondary" icon="at-sign" disabled={pending} onClick={resend}>
                  Resend
                </Button>
                <Button full variant="danger" disabled={pending} onClick={cancel}>
                  Cancel invitation
                </Button>
              </div>
            </SheetBody>
          </>
        )}
      </SheetContent>
    </Sheet>
  );
}
