"use client";

import { useState } from "react";
import { Sheet, SheetBody, SheetContent, SheetHeader } from "@/components/ui/sheet";
import { SearchField } from "@/components/ui/search-field";
import { Row } from "@/components/ui/row";
import { Icon } from "@/components/icon";
import type { StoreModifier } from "./model";

/**
 * "Add modifier": the store's existing Modifiers first, so "Colour" is
 * picked rather than retyped (retyping is what used to collide with the
 * store-wide unique name), and a "New modifier" row at the end that uses
 * whatever was typed in the search box.
 */
export function ModifierPicker({
  open,
  onOpenChange,
  storeModifiers,
  addedIds,
  addedNames,
  onPick,
  onCreate,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  storeModifiers: StoreModifier[];
  addedIds: string[];
  addedNames: string[];
  onPick: (modifier: StoreModifier) => void;
  onCreate: (name: string) => void;
}) {
  const [query, setQuery] = useState("");
  const q = query.trim().toLocaleLowerCase();
  const visible = q ? storeModifiers.filter((m) => m.name.toLocaleLowerCase().includes(q)) : storeModifiers;
  const exact = storeModifiers.some((m) => m.name.toLocaleLowerCase() === q) || addedNames.some((n) => n.toLocaleLowerCase() === q);

  function close() {
    setQuery("");
    onOpenChange(false);
  }

  return (
    <Sheet open={open} onOpenChange={(next) => (next ? onOpenChange(true) : close())}>
      <SheetContent className="h-[80%]">
        <SheetHeader title="Add modifier" />
        <div className="shrink-0 px-5 pb-3">
          <SearchField
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onClear={() => setQuery("")}
            placeholder="Search, or type a new one"
            aria-label="Search modifiers"
          />
        </div>
        <SheetBody className="px-0">
          {storeModifiers.length > 0 ? (
            <p className="px-5 pb-2 font-mono text-label tracking-label uppercase text-text-faint">In this store</p>
          ) : null}
          <div className="border-t border-line-hairline">
            {visible.map((m) => {
              const added = addedIds.includes(m.id);
              const options = m.options.slice(0, 5).join(", ") + (m.options.length > 5 ? ` +${m.options.length - 5}` : "");
              return added ? (
                <Row key={m.id} className="opacity-60">
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-ui text-body-strong text-text-muted">{m.name}</span>
                    <span className="truncate font-ui text-small text-text-faint">{options}</span>
                  </span>
                  <span className="inline-flex items-center gap-1 font-ui text-small-strong text-text-muted">
                    <Icon name="check" size={15} />
                    Added
                  </span>
                </Row>
              ) : (
                <Row
                  key={m.id}
                  onClick={() => {
                    onPick(m);
                    close();
                  }}
                >
                  <span className="flex min-w-0 flex-1 flex-col">
                    <span className="font-ui text-body-strong text-text-strong">{m.name}</span>
                    <span className="truncate font-ui text-small text-text-faint">{options || "No options yet"}</span>
                  </span>
                  {m.productCount > 0 ? (
                    <span className="shrink-0 font-ui text-small text-text-faint">Used by {m.productCount}</span>
                  ) : null}
                </Row>
              );
            })}
            {!q ? (
              <Row>
                <span className="grid size-9 shrink-0 place-items-center rounded-sm border border-dashed border-line-strong text-text-faint">
                  <Icon name="plus" size={16} />
                </span>
                <span className="font-ui text-small text-text-faint">Type a name above to create a new modifier.</span>
              </Row>
            ) : !exact ? (
              <Row
                onClick={() => {
                  onCreate(query.trim());
                  close();
                }}
              >
                <span className="grid size-9 shrink-0 place-items-center rounded-sm border border-dashed border-line-strong text-text-strong">
                  <Icon name="plus" size={16} />
                </span>
                <span className="flex min-w-0 flex-1 flex-col">
                  <span className="truncate font-ui text-body-strong text-text-strong">New modifier “{query.trim()}”</span>
                  <span className="font-ui text-small text-text-faint">Saved for the whole store</span>
                </span>
              </Row>
            ) : null}
          </div>
        </SheetBody>
      </SheetContent>
    </Sheet>
  );
}
