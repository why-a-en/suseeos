import type { StoreSummary } from "@/services/platform";
import { attentionKind } from "./attention";
import { InviteBadge, SuspendedBadge, inviteExpiry } from "./store-bits";

/** Who runs a Store: its Admin, or whoever has been invited to be. */
export function StoreAdmin({ store }: { store: StoreSummary }) {
  const invited = !store.admin && store.adminInvite;
  if (!store.admin && !invited) return <span className="text-text-faint">None</span>;
  return (
    <div className="[overflow-wrap:anywhere]">
      <div className="text-text-strong">{store.admin?.name ?? store.adminInvite?.email}</div>
      <div className="font-ui text-small text-text-faint">{store.admin?.email ?? "Invited"}</div>
    </div>
  );
}

/** Only a Store with a problem gets a chip; a healthy one is quiet text. */
export function StoreStatus({ store }: { store: StoreSummary }) {
  const kind = attentionKind(store);
  if (!kind) return <span className="text-text-faint">Active</span>;

  const why =
    kind === "suspended"
      ? "Members can't sign in"
      : kind === "invite" && store.nextInviteExpiresAt
        ? `Invite ${inviteExpiry(store.nextInviteExpiresAt)}`
        : "Nobody has joined";

  return (
    <div>
      {kind === "suspended" ? (
        <SuspendedBadge />
      ) : (
        <InviteBadge label={kind === "invite" ? "Invite sent" : store.adminInvite ? "Invite lapsed" : "No Admin"} />
      )}
      <div className="pt-1 font-ui text-small text-text-faint">{why}</div>
    </div>
  );
}
