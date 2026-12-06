"use client";

import Link from "next/link";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";
import type { InviteeStatus } from "@/services/invitee";
import type { AppRole } from "@/services/types";

// Inlined rather than imported from @/lib/auth: that module pulls the DB
// layer into the client bundle.
const ROLE_LABEL: Record<AppRole, string> = {
  admin: "Admin",
  support_agent: "Support Agent",
  supplier: "Supplier",
};

/** Whether this status may go on to send an invitation. Lives here, not in
 *  services/invitee.ts, so client forms can use it without bundling the
 *  schema that module queries. */
export function canInvite(status: InviteeStatus): boolean {
  return status.kind !== "member" && status.kind !== "operator";
}

function daysAgo(date: Date): string {
  const days = Math.floor((Date.now() - new Date(date).getTime()) / 86_400_000);
  if (days <= 0) return "today";
  if (days === 1) return "yesterday";
  return `${days} days ago`;
}

/**
 * The line under an invitation form's email field saying what will happen
 * to this address — the answer to "do they already have an account?" before
 * anything is sent. Shared by Add staff and the platform console's Create
 * Store / Invite Admin so all three describe an address the same way.
 *
 * Monochrome like the rest of the system: a blocking state reads as one by
 * its icon and the danger ink, never by a colour that only means "good".
 *
 * `memberHref` turns the "already a member" line into a way to that
 * member — Add staff links their profile; the platform console omits it and
 * says where to go instead (`memberHint`).
 */
export function InviteeStatusLine({
  status,
  memberHref,
  memberHint,
  newStore = false,
}: {
  status: InviteeStatus;
  memberHref?: (memberId: string) => string;
  /** Shown after "already a member" when there's no link — what to do instead. */
  memberHint?: string;
  /** The Store doesn't exist yet (Create Store): word it as "the new Store". */
  newStore?: boolean;
}) {
  switch (status.kind) {
    case "new":
      return (
        <Line icon="user-plus">
          New to SuSeeOS. They&rsquo;ll set their own name and password when they accept.
        </Line>
      );
    case "existing":
      return (
        <Line icon="user">
          Already uses SuSeeOS. They&rsquo;ll sign in with their existing password to join
          {newStore ? " the new store" : ""}, and keep access to their other stores.
        </Line>
      );
    case "invited":
      return (
        <Line icon="clock">
          Invited {daysAgo(status.invitedAt)} as {ROLE_LABEL[status.role]}, not accepted yet. Sending
          again replaces that invitation.
        </Line>
      );
    case "member":
      return (
        <Line icon="x" blocking>
          {status.role === "admin" ? "Already an Admin of this store." : `Already a member of this store (${ROLE_LABEL[status.role]}).`}
          {memberHref ? (
            <>
              {" "}
              <Link
                href={memberHref(status.memberId)}
                className="ds-nav-link text-text-body underline underline-offset-2 transition-opacity duration-fast ease-standard active:opacity-60"
              >
                Open profile
              </Link>
            </>
          ) : memberHint && status.role !== "admin" ? (
            <> {memberHint}</>
          ) : null}
        </Line>
      );
    case "operator":
      return (
        <Line icon="x" blocking>
          This address belongs to a Platform Admin. Operators can&rsquo;t join a store.
        </Line>
      );
  }
}

function Line({
  icon,
  blocking = false,
  children,
}: {
  icon: "user-plus" | "user" | "clock" | "x";
  blocking?: boolean;
  children: React.ReactNode;
}) {
  return (
    <p
      role={blocking ? "alert" : "status"}
      className={cn(
        "flex items-start gap-1.5 font-ui text-small",
        blocking ? "text-danger" : "text-text-muted",
      )}
    >
      <Icon name={icon} size={14} className="mt-[3px] shrink-0" />
      <span className="min-w-0">{children}</span>
    </p>
  );
}
