import type { StoreSummary } from "@/services/platform";

type AttentionKind = "suspended" | "invite" | "lapsed";
type Fields = Pick<StoreSummary, "status" | "memberCount" | "nextInviteExpiresAt">;

export type Attention<S> = { store: S; kind: AttentionKind };

/** Why one Store needs the operator, if it does: it's suspended (its members
 *  are locked out), its first Admin hasn't accepted yet, or that invitation
 *  lapsed with nobody in the Store at all. */
export function attentionKind(store: Fields): AttentionKind | null {
  if (store.status === "suspended") return "suspended";
  if (store.memberCount > 0) return null;
  return store.nextInviteExpiresAt ? "invite" : "lapsed";
}

const URGENCY = { suspended: 0, invite: 1, lapsed: 2 } as const;

/** Every Store that needs the operator, most urgent first; waiting invites
 *  soonest-to-lapse first. */
export function needsAttention<S extends Fields>(stores: S[]): Attention<S>[] {
  const expiry = (s: Fields) => s.nextInviteExpiresAt?.getTime() ?? 0;
  return stores
    .flatMap((store) => {
      const kind = attentionKind(store);
      return kind ? [{ store, kind }] : [];
    })
    .sort(
      (a, b) =>
        URGENCY[a.kind] - URGENCY[b.kind] || (a.kind === "invite" ? expiry(a.store) - expiry(b.store) : 0),
    );
}
