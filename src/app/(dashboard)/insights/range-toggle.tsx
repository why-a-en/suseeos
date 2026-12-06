"use client";

import { useTransition } from "react";
import { useQueryState } from "nuqs";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { INSIGHTS_RANGES, type InsightsRange } from "./range";

const OPTIONS: { value: InsightsRange; label: string }[] = [
  { value: "7d", label: "7 days" },
  { value: "30d", label: "30 days" },
];

/** `?range=` drives the server render (shallow: false), the same contract as
 *  the Orders log's filters. The body fades while the new window loads so
 *  last week's numbers never pose as this month's. */
export function RangeToggle({ children }: { children: React.ReactNode }) {
  const [pending, startTransition] = useTransition();
  const [range, setRange] = useQueryState<InsightsRange>("range", {
    defaultValue: "7d",
    parse: (v) => (INSIGHTS_RANGES.includes(v as InsightsRange) ? (v as InsightsRange) : "7d"),
    serialize: (v) => v,
    clearOnDefault: true,
    shallow: false,
    startTransition,
  });

  return (
    <>
      <div className="px-5 pt-4">
        <SegmentedControl options={OPTIONS} value={range} onChange={setRange} />
      </div>
      <div className={pending ? "opacity-55 transition-opacity duration-fast ease-standard" : "transition-opacity duration-fast ease-standard"}>
        {children}
      </div>
    </>
  );
}
