"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { cartesian } from "@/lib/combinations";
import { cn } from "@/lib/utils";
import { cleanPriceInput, overrideKey, type FormModifier, type FormOverride } from "./model";

/**
 * The Prices screen: one row per Combination. The base price covers every
 * row; a row's own price is only filled in where it differs (its field
 * shows the base price as a placeholder otherwise), and its switch turns a
 * Combination that doesn't exist off. Grouped by the first Modifier so a
 * Colour × Size table reads as one block per colour, each with its own
 * "Set all" for when a whole colour costs more.
 */
export function PricesEditor({
  modifiers,
  basePrice,
  onBasePriceChange,
  overrides,
  onOverridesChange,
}: {
  modifiers: FormModifier[];
  basePrice: string;
  onBasePriceChange: (price: string) => void;
  overrides: Record<string, FormOverride>;
  onOverridesChange: (next: Record<string, FormOverride>) => void;
}) {
  const [groupPrice, setGroupPrice] = useState<{ group: string; price: string } | null>(null);
  const combos = cartesian(modifiers.map((m) => m.selected));
  const [first, ...rest] = modifiers;

  function get(values: string[]): FormOverride {
    return overrides[overrideKey(modifiers, values)] ?? { price: "", isSold: true };
  }

  function set(values: string[], patch: Partial<FormOverride>) {
    const key = overrideKey(modifiers, values);
    const next = { ...get(values), ...patch };
    const copy = { ...overrides };
    if (!next.price && next.isSold) delete copy[key];
    else copy[key] = next;
    onOverridesChange(copy);
  }

  /** Base price for everything: clears every row's own price, keeps which
   *  Combinations are switched off. */
  function fillAll() {
    const copy: Record<string, FormOverride> = {};
    for (const [key, o] of Object.entries(overrides)) if (!o.isSold) copy[key] = { price: "", isSold: false };
    onOverridesChange(copy);
  }

  function applyGroup(group: string, price: string) {
    const copy = { ...overrides };
    for (const values of combos.filter((c) => c[0] === group)) {
      const key = overrideKey(modifiers, values);
      const isSold = copy[key]?.isSold ?? true;
      const own = price === basePrice ? "" : price;
      if (!own && isSold) delete copy[key];
      else copy[key] = { price: own, isSold };
    }
    onOverridesChange(copy);
    setGroupPrice(null);
  }

  const groups = rest.length > 0 ? first.selected.map((g) => ({ label: g, rows: combos.filter((c) => c[0] === g) })) : [{ label: null, rows: combos }];

  return (
    <div className="grid gap-1 pb-6">
      <section className="mx-5 mt-4 mb-2 grid gap-2.5 rounded-md border border-line-hairline bg-surface-card p-3.5">
        <span className="font-mono text-label tracking-label uppercase text-text-muted">
          Base price <span className="text-text-strong">*</span>
        </span>
        <div className="flex gap-2">
          <Input
            className="min-w-0 flex-1"
            inputMode="decimal"
            suffix="MMK"
            aria-label="Base price"
            placeholder="15000"
            value={basePrice}
            onChange={(e) => onBasePriceChange(cleanPriceInput(e.target.value))}
          />
          <Button type="button" variant="secondary" onClick={fillAll} disabled={!Object.values(overrides).some((o) => o.price)}>
            Use for all
          </Button>
        </div>
        <p className="font-ui text-small text-text-faint">Every combination sells for this. Change only the ones that differ.</p>
      </section>

      {groups.map((group) => (
        <section key={group.label ?? "all"}>
          {group.label !== null ? (
            <div className="flex items-center justify-between px-5 pt-4 pb-1.5">
              <span className="font-mono text-label tracking-label uppercase text-text-muted">{group.label}</span>
              {groupPrice?.group === group.label ? null : (
                <button
                  type="button"
                  onClick={() => setGroupPrice({ group: group.label!, price: "" })}
                  className="cursor-pointer py-2 font-ui text-small-strong text-text-strong underline underline-offset-3 transition-opacity duration-fast ease-standard active:opacity-60"
                >
                  Set all {group.label}
                </button>
              )}
            </div>
          ) : null}
          {groupPrice && groupPrice.group === group.label ? (
            <div className="flex gap-2 px-5 pb-3">
              <Input
                autoFocus
                className="min-w-0 flex-1"
                inputMode="decimal"
                suffix="MMK"
                aria-label={`Price for every ${group.label}`}
                placeholder={basePrice || "Price"}
                value={groupPrice.price}
                onChange={(e) => setGroupPrice({ ...groupPrice, price: cleanPriceInput(e.target.value) })}
              />
              <Button type="button" variant="secondary" onClick={() => setGroupPrice(null)}>
                Cancel
              </Button>
              <Button type="button" disabled={!groupPrice.price} onClick={() => applyGroup(groupPrice.group, groupPrice.price)}>
                Apply
              </Button>
            </div>
          ) : null}

          <ul className="border-b border-line-hairline">
            {group.rows.map((values) => {
              const o = get(values);
              const label = (group.label !== null ? values.slice(1) : values).join(" / ");
              const full = values.join(" / ");
              return (
                <li key={values.join("\u0000")} className="flex min-h-15 items-center gap-3 border-t border-line-hairline px-5 py-2">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className={cn("truncate font-ui text-body-strong", o.isSold ? "text-text-strong" : "text-text-muted line-through")}>
                      {label}
                    </span>
                    {!o.isSold ? <span className="font-ui text-small text-text-faint">Not sold — hidden from orders</span> : null}
                  </span>
                  {o.isSold ? (
                    <Input
                      className={cn("w-34 shrink-0 [&_input]:text-right [&_input]:tabular-nums", o.price && "border-text-muted")}
                      inputMode="decimal"
                      suffix="MMK"
                      aria-label={`${full} price`}
                      placeholder={basePrice ? Number(basePrice).toLocaleString() : "Price"}
                      value={o.price}
                      onChange={(e) => set(values, { price: cleanPriceInput(e.target.value) })}
                    />
                  ) : null}
                  <Switch checked={o.isSold} onCheckedChange={(isSold) => set(values, { isSold })} aria-label={`Sell ${full}`} />
                </li>
              );
            })}
          </ul>
        </section>
      ))}
    </div>
  );
}
