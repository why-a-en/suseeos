import { Badge } from "@/components/ui/badge";
import { initials } from "@/lib/initials";
import { cn } from "@/lib/utils";

// Small pieces the operator screens share — Home, the Stores list and a
// Store's own page all show the same monogram and the same two states, and
// they should read identically on each. No hooks, so Server and Client
// Components can both use them.

/** A Store's monogram tile — rounded-square, unlike a person's circle, so a
 *  Store and a user never look alike in a mixed list. */
export function StoreMonogram({ name, size = "md" }: { name: string; size?: "md" | "lg" }) {
  return (
    <span
      aria-hidden="true"
      className={cn(
        "flex shrink-0 items-center justify-center border border-line-hairline bg-surface-raised font-ui text-text-strong",
        size === "lg" ? "size-13 rounded-md text-title font-semibold" : "size-9 rounded-sm text-small-strong",
      )}
    >
      {initials(name)}
    </span>
  );
}

/** Monochrome system: suspension is marked by the hatched danger chip, never
 *  by coloured text (text-danger is the same ink as body copy). */
export function SuspendedBadge() {
  return <Badge tone="danger">Suspended</Badge>;
}

export function InviteBadge({ label = "Invite sent" }: { label?: string }) {
  return <Badge tone="quiet">{label}</Badge>;
}

export function formatDate(date: Date): string {
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });
}

export function formatShortDate(date: Date): string {
  return new Date(date).toLocaleDateString("en-GB", { day: "numeric", month: "short" });
}

/** "expires today" / "expires tomorrow" / "expires in 5 days". */
export function inviteExpiry(expiresAt: Date, now: Date = new Date()): string {
  const days = Math.floor((new Date(expiresAt).getTime() - now.getTime()) / 86_400_000);
  if (days <= 0) return "expires today";
  if (days === 1) return "expires tomorrow";
  return `expires in ${days} days`;
}

export function plural(n: number, word: string, pluralWord = `${word}s`): string {
  return `${n} ${n === 1 ? word : pluralWord}`;
}
