"use client";

import { useSyncExternalStore, type ReactNode } from "react";
import { Sheet, SheetContent } from "@/components/ui/sheet";

/** Tailwind's `md` — where the operator console switches from its phone
 *  column to its web layout. */
const WIDE = "(min-width: 48rem)";

function useWide(): boolean {
  return useSyncExternalStore(
    (onChange) => {
      const mq = window.matchMedia(WIDE);
      mq.addEventListener("change", onChange);
      return () => mq.removeEventListener("change", onChange);
    },
    () => window.matchMedia(WIDE).matches,
    () => false,
  );
}

/** A bottom sheet on a phone; on a wide screen, a panel at the right edge.
 *
 *  As a panel it's non-modal on purpose: the list beside it stays live, so
 *  clicking another row swaps what the panel shows instead of only closing
 *  it. It closes with its ✕ or Escape. */
export function SideSheet({
  open,
  onOpenChange,
  children,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  children: ReactNode;
}) {
  const wide = useWide();
  return (
    <Sheet open={open} onOpenChange={onOpenChange} modal={!wide}>
      <SheetContent panel onInteractOutside={wide ? (e) => e.preventDefault() : undefined}>
        {children}
      </SheetContent>
    </Sheet>
  );
}
