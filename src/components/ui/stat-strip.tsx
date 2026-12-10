import type { ReactNode } from "react";

import { Figure } from "@/components/ui/figure";
import { cn } from "@/lib/utils";

/** A pair of figures set straight on the page between two rules.
 *
 *  Deliberately has no fill, no corner radius and no shadow: those belong to
 *  things that can be tapped (Home's shortcuts, cards, panels). A boxed
 *  figure beside a boxed shortcut reads as a button that does nothing. */
export function StatStrip({ children, className }: { children: ReactNode; className?: string }) {
  return <dl className={cn("mx-5 grid grid-cols-2 border-y border-line-strong", className)}>{children}</dl>;
}

/** One figure in a StatStrip: number above, label below. */
export function Stat({ value, label }: { value: string | number; label: string }) {
  return (
    <div className="flex min-w-0 flex-col-reverse gap-1.5 py-3.5 even:border-l even:border-line-strong even:pl-3.5">
      <dt className="truncate font-mono text-label tracking-label uppercase text-text-faint">{label}</dt>
      <dd className="m-0 font-ui text-metric-lg tracking-metric text-text-strong [font-variant-numeric:tabular-nums]">
        <Figure value={value} />
      </dd>
    </div>
  );
}
