"use client";

import { useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/icon";
import type { StoreSummary } from "@/services/platform";
import type { Attention } from "./_components/attention";
import { InviteBadge, StoreMonogram, SuspendedBadge, formatDate, formatShortDate, inviteExpiry, plural } from "./_components/store-bits";
import { Identity, ROW_HIT, ROW_LINK, StoreLink, Td, Th, WebHeader, WebPage, WebSection, WebTable } from "./_components/web";
import { StoreAdmin } from "./_components/store-cells";
import { resendStoreInvitationAction, setStoreStatusAction } from "./stores/actions";

/** The operator Home from `md` up: what needs attention, each with its fix
 *  beside it, then the newest Stores. */
export function HomeWeb({
  greeting,
  summary,
  attention,
  newest,
  total,
}: {
  greeting: string;
  summary: string;
  attention: Attention<StoreSummary>[];
  newest: StoreSummary[];
  total: number;
}) {
  return (
    <WebPage>
      <WebHeader
        title={greeting}
        sub={summary}
        action={
          <Button asChild>
            <Link href="/platform/stores?new=1" className="ds-nav-link">
              <Icon name="plus" size={17} />
              New Store
            </Link>
          </Button>
        }
      />

      {attention.length > 0 && (
        <WebSection title="Needs attention" right={attention.length}>
          <div className="overflow-hidden rounded-md border border-line-hairline bg-surface-card">
            {attention.map((a) => (
              <AttentionRow key={a.store.id} {...a} />
            ))}
          </div>
        </WebSection>
      )}

      {newest.length > 0 && (
        <WebSection
          title="Newest Stores"
          right={
            <Link href="/platform/stores" className="text-text-body underline">
              See all {total}
            </Link>
          }
        >
          <WebTable>
            <thead>
              <tr>
                <Th className="w-[38%]">Store</Th>
                <Th className="w-[32%]">Admin</Th>
                <Th className="w-[14%]">Members</Th>
                <Th className="w-[16%]">Created</Th>
              </tr>
            </thead>
            <tbody>
              {newest.map((store) => (
                <tr key={store.id} className={ROW_LINK}>
                  <Td>
                    <Identity
                      mark={<StoreMonogram name={store.name} />}
                      name={<StoreLink id={store.id} name={store.name} className={ROW_HIT} />}
                      sub={store.slug}
                    />
                  </Td>
                  <Td>
                    <StoreAdmin store={store} />
                  </Td>
                  <Td>{store.memberCount}</Td>
                  <Td>{formatDate(store.createdAt)}</Td>
                </tr>
              ))}
            </tbody>
          </WebTable>
        </WebSection>
      )}
    </WebPage>
  );
}

function reason({ store, kind }: Attention<StoreSummary>): string {
  if (kind === "suspended") {
    if (store.memberCount === 0) return "Suspended, with no members";
    return store.memberCount === 1
      ? "Suspended, so its 1 member can't sign in"
      : `Suspended, so its ${plural(store.memberCount, "member")} can't sign in`;
  }
  const who = store.adminInvite?.email;
  if (kind === "invite") {
    const when = store.nextInviteExpiresAt ? `, ${inviteExpiry(store.nextInviteExpiresAt)}` : "";
    return `${who ?? "The Admin"} hasn't accepted${when}`;
  }
  return store.adminInvite
    ? `${who}'s invite lapsed on ${formatShortDate(store.adminInvite.expiresAt)}`
    : "No members, and nobody invited";
}

function AttentionRow(attention: Attention<StoreSummary>) {
  const { store, kind } = attention;
  const [pending, startTransition] = useTransition();

  function run(action: () => Promise<{ error?: string }>, success: string) {
    startTransition(async () => {
      const result = await action();
      if (result.error) toast.error(result.error);
      else toast.success(success);
    });
  }

  return (
    <div className="flex items-center gap-4 border-b border-line-hairline px-4 py-3.5 last:border-b-0">
      <div className="min-w-0 flex-1">
        <Identity
          mark={<StoreMonogram name={store.name} />}
          name={<StoreLink id={store.id} name={store.name} />}
          sub={reason(attention)}
        />
      </div>
      {kind === "suspended" ? (
        <SuspendedBadge />
      ) : (
        <InviteBadge label={kind === "invite" ? "Invite sent" : "Invite lapsed"} />
      )}
      <div className="flex w-[120px] shrink-0 justify-end">
        {kind === "suspended" ? (
          <Button
            size="sm"
            variant="secondary"
            disabled={pending}
            onClick={() => run(() => setStoreStatusAction(store.id, "active"), `${store.name} restored.`)}
          >
            Restore
          </Button>
        ) : store.adminInvite ? (
          <Button
            size="sm"
            variant={kind === "lapsed" ? "primary" : "secondary"}
            disabled={pending}
            onClick={() => {
              const invite = store.adminInvite;
              if (!invite) return;
              run(
                () => resendStoreInvitationAction(store.id, invite.id),
                `Invitation resent to ${invite.email}.`,
              );
            }}
          >
            Resend invite
          </Button>
        ) : (
          <Button size="sm" variant="secondary" asChild>
            <Link href={`/platform/stores/${store.id}`} className="ds-nav-link">
              Open Store
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}
