"use client";

import { useActionState, useMemo, useState, useTransition } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { SectionHeader } from "@/components/ui/section-header";
import { Row } from "@/components/ui/row";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { SheetHeader, SheetBody, SheetFooter } from "@/components/ui/sheet";
import { SideSheet } from "@/components/ui/side-sheet";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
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
import { useEmailCheck } from "@/lib/use-email-check";
import { canInvite, InviteeStatusLine } from "@/components/invitee-status";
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
  Identity,
  ROW_HIT,
  ROW_LINK,
  Td,
  Th,
  WEB_DIALOG,
  WebHeader,
  WebPage,
  WebSection,
  WebTable,
} from "../../_components/web";
import {
  cancelStoreInvitationAction,
  checkStoreAdminEmailAction,
  deletePlatformUserAction,
  deleteStoreAction,
  inviteStoreAdminAction,
  makeStoreAdminAction,
  resendStoreInvitationAction,
  revokeStoreAccessAction,
  setStoreStatusAction,
} from "../actions";

const ROLE_LABELS = {
  admin: "Admin",
  support_agent: "Support",
  supplier: "Supplier",
} as const;

type PendingInvitation = StoreDetail["pendingInvitations"][number];
type Member = StoreDetail["members"][number];

export function StoreDetailView({ store }: { store: StoreDetail }) {
  const [pending, startTransition] = useTransition();
  const [selectedInvite, setSelectedInvite] = useState<PendingInvitation | null>(null);
  const [selectedMember, setSelectedMember] = useState<Member | null>(null);
  const [invitingAdmin, setInvitingAdmin] = useState(false);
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

  // Shared by both layouts: stacked on a phone, one strip on a wide screen.
  const dangerZone = (
    <div className="overflow-hidden rounded-md border border-line-strong lg:grid lg:grid-cols-2">
      {/* Suspension is the only lever over a client account (ADR-0002
          §8) — a suspended Store resolves to no session for every one
          of its members on their next request. So it asks first;
          restoring doesn't need to. */}
      <div className="flex items-center gap-3 border-b border-line-hairline px-4 py-3.5 lg:border-b-0">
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
  );

  // One panel at a time: on a wide screen the list behind stays clickable.
  function openPanel(next: { member?: Member; invite?: PendingInvitation; inviteAdmin?: boolean }) {
    setSelectedMember(next.member ?? null);
    setSelectedInvite(next.invite ?? null);
    setInvitingAdmin(next.inviteAdmin ?? false);
  }

  function resend(invite: PendingInvitation) {
    startTransition(async () => {
      const result = await resendStoreInvitationAction(store.id, invite.id);
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(`Invitation resent to ${invite.email}.`);
      // The resend replaced the row this panel was showing.
      setSelectedInvite(null);
    });
  }

  return (
    <>
    <WebPage panelOpen={selectedMember !== null || selectedInvite !== null || invitingAdmin}>
      <WebHeader
        title={store.name}
        sub={`${store.slug}, created ${formatDate(store.createdAt)}`}
        badge={suspended ? <SuspendedBadge /> : <Badge>Active</Badge>}
        back={{ href: "/platform/stores", label: "Back to Stores" }}
        action={
          <Button variant="secondary" icon="plus" onClick={() => openPanel({ inviteAdmin: true })}>
            Invite Admin
          </Button>
        }
      />

      <WebSection
        title="People"
        right={[
          plural(store.members.length, "member"),
          store.pendingInvitations.length > 0 && `${store.pendingInvitations.length} invited`,
        ]
          .filter(Boolean)
          .join(", ")}
      >
        {store.members.length + store.pendingInvitations.length === 0 ? (
          <p className="rounded-md border border-line-hairline bg-surface-card px-4 py-4 font-ui text-small text-text-faint">
            Nobody yet. Invite an Admin to get this Store started.
          </p>
        ) : (
          <WebTable>
            <thead>
              <tr>
                <Th className="w-[46%]">Person</Th>
                <Th className="w-[16%]">Role</Th>
                <Th className="w-[22%]">Status</Th>
                <Th className="w-[16%]">
                  <span className="sr-only">Actions</span>
                </Th>
              </tr>
            </thead>
            <tbody>
              {store.members.map((member) => (
                <tr key={member.userId} className={cn(selectedMember?.userId === member.userId && "bg-surface-hover")}>
                  <Td>
                    <Identity
                      mark={
                        <span
                          aria-hidden="true"
                          className="flex size-9 shrink-0 items-center justify-center rounded-full bg-surface-raised font-ui text-small-strong text-text-body"
                        >
                          {initials(member.name)}
                        </span>
                      }
                      name={member.name}
                      sub={member.email}
                    />
                  </Td>
                  <Td>
                    <Badge tone="quiet">{ROLE_LABELS[member.role]}</Badge>
                  </Td>
                  <Td>
                    {member.status === "suspended" ? <SuspendedBadge /> : `Joined ${formatShortDate(member.joinedAt)}`}
                  </Td>
                  <Td className="text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      aria-label={`Manage ${member.name}`}
                      onClick={() => openPanel({ member })}
                    >
                      Manage
                    </Button>
                  </Td>
                </tr>
              ))}
              {store.pendingInvitations.map((invite) => (
                <tr
                  key={invite.id}
                  className={cn(ROW_LINK, selectedInvite?.id === invite.id && "bg-surface-hover")}
                >
                  <Td>
                    <Identity
                      mark={
                        <span
                          aria-hidden="true"
                          className="size-9 shrink-0 rounded-full border border-dashed border-line-strong"
                        />
                      }
                      name={
                        <button
                          type="button"
                          onClick={() => openPanel({ invite })}
                          className={cn(ROW_HIT, "cursor-pointer [overflow-wrap:anywhere]")}
                        >
                          {invite.email}
                        </button>
                      }
                      sub="Hasn't accepted yet"
                    />
                  </Td>
                  <Td>
                    <Badge tone="quiet">{ROLE_LABELS[invite.role]}</Badge>
                  </Td>
                  <Td>
                    {invite.expired
                      ? `Invite lapsed ${formatShortDate(invite.expiresAt)}`
                      : `Invite ${inviteExpiry(invite.expiresAt)}`}
                  </Td>
                  <Td className="text-right">
                    <Button
                      size="sm"
                      variant="secondary"
                      className="relative z-[1]"
                      aria-label={`Resend the invitation to ${invite.email}`}
                      disabled={pending}
                      onClick={() => resend(invite)}
                    >
                      Resend
                    </Button>
                  </Td>
                </tr>
              ))}
            </tbody>
          </WebTable>
        )}
      </WebSection>

      <WebSection title="Danger zone">{dangerZone}</WebSection>
    </WebPage>
    <Screen className="md:hidden">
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
              <Row key={member.userId} onClick={() => openPanel({ member })}>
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
                  <Icon name="chevron-right" size={16} className="text-text-faint" />
                </div>
              </Row>
            ))}
          </div>
        )}

        <div className="px-5 pt-3">
          <Button full variant="secondary" icon="plus" onClick={() => openPanel({ inviteAdmin: true })}>
            Invite Admin
          </Button>
        </div>

        {/* Hidden entirely once nobody's waiting — almost always just the
            first Admin's, until it's accepted. */}
        {store.pendingInvitations.length > 0 && (
          <>
            <SectionHeader className="mt-3" right={`${store.pendingInvitations.length}`}>
              Pending invitations
            </SectionHeader>
            <div className="border-t border-line-hairline">
              {store.pendingInvitations.map((invite) => (
                <Row key={invite.id} onClick={() => openPanel({ invite })}>
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-full border border-dashed border-line-strong text-text-faint">
                    <Icon name="at-sign" size={16} />
                  </span>
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="truncate">{invite.email}</span>
                    <span className="truncate font-ui text-small text-text-faint">
                      {ROLE_LABELS[invite.role]} ·{" "}
                      {invite.expired ? (
                        <span className="text-danger">expired {formatShortDate(invite.expiresAt)}</span>
                      ) : (
                        inviteExpiry(invite.expiresAt)
                      )}
                    </span>
                  </div>
                  <Icon name="chevron-right" size={16} className="shrink-0 text-text-faint" />
                </Row>
              ))}
            </div>
          </>
        )}

        <SectionHeader className="mt-5">Danger zone</SectionHeader>
        <div className="mx-5 mb-8">{dangerZone}</div>
      </ScrollBody>
    </Screen>

      <InviteSheet
        storeId={store.id}
        invite={selectedInvite}
        onClose={() => setSelectedInvite(null)}
      />
      <MemberSheet
        storeId={store.id}
        storeName={store.name}
        member={selectedMember}
        onClose={() => setSelectedMember(null)}
      />
      <SideSheet open={invitingAdmin} onOpenChange={setInvitingAdmin}>
        {/* Fresh form (and fresh useActionState) on every open, so the last
            send's confirmation never greets the next one. */}
          {invitingAdmin && (
            <InviteAdminForm storeId={store.id} storeName={store.name} onDone={() => setInvitingAdmin(false)} />
          )}
      </SideSheet>

      <AlertDialog open={confirmSuspend} onOpenChange={setConfirmSuspend}>
        <AlertDialogContent className={WEB_DIALOG}>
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
        <AlertDialogContent className={WEB_DIALOG}>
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
    </>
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
    <SideSheet open={invite !== null} onOpenChange={(open) => !open && onClose()}>
        {invite && (
          <>
            <SheetHeader title={invite.email} eyebrow={`Invited as ${ROLE_LABELS[invite.role]}`} />
            <SheetBody className="grid gap-5">
              <p className="font-ui text-small text-text-faint">
                {invite.expired ? (
                  <>
                    <span className="text-danger">Expired {formatDate(invite.expiresAt)}</span> without
                    being accepted. Resend issues a fresh link, good for another 7 days.
                  </>
                ) : (
                  <>
                    Expires {formatDate(invite.expiresAt)} (
                    {inviteExpiry(invite.expiresAt).replace("expires ", "")}). Not yet accepted — nothing
                    about this person exists beyond this invitation.
                  </>
                )}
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
    </SideSheet>
  );
}

/** One member's levers, least to most destructive: promote to Admin,
 *  revoke their access to this Store, delete their account entirely. The
 *  last two each confirm first. The server refuses either when it would
 *  leave a Store with no active Admin, and deletion when they have Orders,
 *  Products or impersonation history on record. */
function MemberSheet({
  storeId,
  storeName,
  member,
  onClose,
}: {
  storeId: string;
  storeName: string;
  member: Member | null;
  onClose: () => void;
}) {
  const [pending, startTransition] = useTransition();
  const [confirm, setConfirm] = useState<"revoke" | "delete" | null>(null);

  function run(
    action: () => Promise<{ error?: string }>,
    success: string,
  ) {
    setConfirm(null);
    startTransition(async () => {
      const result = await action();
      if (result.error) {
        toast.error(result.error);
        return;
      }
      toast.success(success);
      onClose();
    });
  }

  return (
    <>
      <SideSheet open={member !== null} onOpenChange={(open) => !open && onClose()}>
          {member && (
            <>
              <SheetHeader title={member.name} eyebrow={ROLE_LABELS[member.role]} />
              <SheetBody className="grid gap-5">
                <p className="font-ui text-small text-text-faint">
                  {member.email} · joined {formatDate(member.joinedAt)}
                  {member.status === "suspended" && " · membership suspended"}
                </p>
                <div className="grid gap-3">
                  {member.role !== "admin" && (
                    <Button
                      full
                      variant="secondary"
                      disabled={pending}
                      onClick={() =>
                        run(
                          () => makeStoreAdminAction(storeId, member.userId),
                          `${member.name} is now an Admin of ${storeName}.`,
                        )
                      }
                    >
                      Make Admin
                    </Button>
                  )}
                  <Button full variant="danger" disabled={pending} onClick={() => setConfirm("revoke")}>
                    Revoke access
                  </Button>
                  <Button full variant="danger" disabled={pending} onClick={() => setConfirm("delete")}>
                    Delete user
                  </Button>
                </div>
              </SheetBody>
            </>
          )}
      </SideSheet>

      <AlertDialog open={confirm === "revoke"} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent className={WEB_DIALOG}>
          <AlertDialogHeader>
            <AlertDialogTitle>Revoke {member?.name}&rsquo;s access?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              They&rsquo;re removed from {storeName} and signed out of it on their next request. Their
              account, any other Stores, and everything they recorded here stay.
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            <Button
              full
              variant="danger"
              disabled={pending}
              onClick={() =>
                member &&
                run(
                  () => revokeStoreAccessAction(storeId, member.userId),
                  `${member.name} no longer has access to ${storeName}.`,
                )
              }
            >
              Revoke access
            </Button>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirm === "delete"} onOpenChange={(open) => !open && setConfirm(null)}>
        <AlertDialogContent className={WEB_DIALOG}>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {member?.name}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              Their account ({member?.email}) is deleted — every Store they belong to loses them, and
              they can&rsquo;t sign in again. This can&rsquo;t be undone. Only possible while they have
              no Orders or Products on record; otherwise revoke their access instead.
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            <Button
              full
              variant="danger"
              disabled={pending}
              onClick={() =>
                member &&
                run(() => deletePlatformUserAction(storeId, member.userId), `${member.email} deleted.`)
              }
            >
              Delete user
            </Button>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}

function InviteAdminForm({
  storeId,
  storeName,
  onDone,
}: {
  storeId: string;
  storeName: string;
  onDone: () => void;
}) {
  const [state, formAction, pending] = useActionState(
    inviteStoreAdminAction.bind(null, storeId),
    undefined,
  );
  // Memoized: useEmailCheck re-runs its check whenever `action` changes
  // identity, and a fresh .bind() every render would loop.
  const checkEmail = useMemo(() => checkStoreAdminEmailAction.bind(null, storeId), [storeId]);
  const emailCheck = useEmailCheck(checkEmail);
  // Only once the check has answered for the address in the field.
  const invitee = emailCheck.status === "valid" ? emailCheck.result?.invitee : undefined;
  const sendable = invitee !== undefined && canInvite(invitee);

  if (state?.invitedEmail) {
    return (
      <>
        <SheetHeader title="Invitation sent" />
        <SheetBody>
          <p className="font-ui text-small text-text-body">
            We&apos;ve invited <span className="font-medium">{state.invitedEmail}</span> to join{" "}
            {storeName} as an Admin. The link is good for 7 days — it shows under Pending
            invitations until they accept.
          </p>
        </SheetBody>
        <SheetFooter>
          <Button full onClick={onDone}>
            Done
          </Button>
        </SheetFooter>
      </>
    );
  }

  return (
    <>
      <SheetHeader title="Invite Admin" eyebrow={storeName} />
      <form action={formAction} className="md:flex md:min-h-0 md:flex-1 md:flex-col">
        <SheetBody className="grid gap-4">
          <Field
            label="Email"
            required
            hint={
              emailCheck.status === "checking"
                ? "Checking…"
                : invitee
                  ? undefined
                  : "Someone already in this Store? Open them under Members and make them Admin."
            }
            error={emailCheck.status === "invalid" ? emailCheck.error : undefined}
          >
            <Input
              name="email"
              type="email"
              autoComplete="off"
              icon="at-sign"
              placeholder="name@example.com"
              value={emailCheck.value}
              onChange={(e) => emailCheck.setValue(e.target.value)}
              invalid={emailCheck.status === "invalid" || (invitee !== undefined && !sendable)}
              className={cn(emailCheck.status === "checking" && "ds-working")}
            />
            {invitee && (
              <InviteeStatusLine status={invitee} memberHint="Make them Admin from Members instead." />
            )}
          </Field>
          {state?.error && <p className="font-ui text-small text-danger">{state.error}</p>}
        </SheetBody>
        <SheetFooter>
          <Button full type="submit" disabled={pending || !sendable}>
            {pending ? "Sending…" : invitee?.kind === "invited" ? "Resend invitation" : "Send invitation"}
          </Button>
        </SheetFooter>
      </form>
    </>
  );
}
