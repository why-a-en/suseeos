"use client";

import { useMemo, useRef, useState, useTransition, type ReactNode } from "react";
import { unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody, Foot } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { OptionChips } from "@/components/ui/option-chips";
import { TagInput } from "@/components/ui/tag-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ImageUploadField } from "@/components/image-upload-field";
import { Icon } from "@/components/icon";
import { MAX_COMBINATIONS, cartesian, formatPriceRange } from "@/lib/combinations";
import { cn } from "@/lib/utils";
import { saveProductAction } from "../actions";
import { ModifierPicker } from "./modifier-picker";
import { PricesEditor } from "./prices-editor";
import { SourceLinksField } from "./source-links-field";
import {
  cleanPriceInput,
  overrideKey,
  type FormModifier,
  type FormOverride,
  type ProductFormInitial,
  type SourceLinkDraft,
  type StoreModifier,
} from "./model";

type ProductType = "simple" | "modifiers";

const EMPTY: ProductFormInitial = {
  name: "",
  description: "",
  price: "",
  images: [],
  sourceLinks: [],
  tags: [],
  modifiers: [],
  combinations: [],
};

/**
 * The one product form, for both /products/new and /products/[id]/edit.
 * Creating lands back on the list; editing lands on the product's own
 * read-only page (saveProductAction).
 *
 * Photos lead (they're how staff recognise a product), then name, then the
 * type: Simple (one price, nothing to pick on an order) or With modifiers
 * (store Modifiers picked from a sheet, Options picked as chips, and a
 * Prices screen for Combinations that cost more or don't exist). Details —
 * description and source links — come last; Save is pinned.
 *
 * Switching back to Simple hides the Modifiers but keeps them in state
 * until Save, so switching again restores them. Saving as Simple saves none.
 *
 * The Prices screen is a step within this screen (TopBar `onBack`), not a
 * route, so nothing typed is lost going in and out. The form stays mounted
 * underneath because ImageUploadField holds in-flight uploads in its own
 * state.
 */
export function ProductForm({
  productId,
  initial = EMPTY,
  storeModifiers,
  storeTags = [],
  title,
  backHref = "/products",
  banner,
  after,
}: {
  productId?: string;
  initial?: ProductFormInitial;
  storeModifiers: StoreModifier[];
  /** The store's Tags, most-used first — offered as one-tap suggestions. */
  storeTags?: string[];
  title: string;
  /** Where Back goes: the list when creating, the product when editing. */
  backHref?: string;
  banner?: ReactNode;
  /** Below the form, outside it — the edit screen's Archive section. */
  after?: ReactNode;
}) {
  const formRef = useRef<HTMLFormElement>(null);
  const [pending, startTransition] = useTransition();
  const [view, setView] = useState<"form" | "prices">("form");
  const [pickerOpen, setPickerOpen] = useState(false);

  const [type, setType] = useState<ProductType>(initial.modifiers.length ? "modifiers" : "simple");
  const [name, setName] = useState(initial.name);
  const [description, setDescription] = useState(initial.description);
  const [price, setPrice] = useState(initial.price);
  const [tags, setTags] = useState<string[]>(initial.tags);
  const tagSuggestions = useMemo(() => {
    const on = new Set(tags.map((t) => t.toLocaleLowerCase()));
    return storeTags.filter((t) => !on.has(t.toLocaleLowerCase())).slice(0, 12);
  }, [tags, storeTags]);
  const [modifiers, setModifiers] = useState<FormModifier[]>(() =>
    initial.modifiers.map((m) => ({ ...m, key: crypto.randomUUID() })),
  );
  const [overrides, setOverrides] = useState<Record<string, FormOverride>>(() => {
    const out: Record<string, FormOverride> = {};
    for (const c of initial.combinations) {
      out[overrideKey(initial.modifiers, c.values)] = { price: c.price ?? "", isSold: c.isSold };
    }
    return out;
  });
  const [links, setLinks] = useState<SourceLinkDraft[]>(() =>
    initial.sourceLinks.map((l) => ({ key: crypto.randomUUID(), url: l.url, note: l.note ?? "" })),
  );
  const [linkDraft, setLinkDraft] = useState("");
  const [newOptionFor, setNewOptionFor] = useState<string | null>(null);

  const active = modifiers.filter((m) => m.selected.length > 0);
  const combos = useMemo(() => cartesian(active.map((m) => m.selected)), [active]);
  const summary = useMemo(() => {
    let min = Infinity;
    let max = -Infinity;
    let off = 0;
    for (const values of combos) {
      const o = overrides[overrideKey(active, values)];
      if (o && !o.isSold) {
        off++;
        continue;
      }
      const p = o?.price || price;
      if (!p) continue;
      min = Math.min(min, Number(p));
      max = Math.max(max, Number(p));
    }
    return { range: min === Infinity ? null : { min, max }, off };
  }, [combos, overrides, active, price]);

  function updateModifier(key: string, patch: Partial<FormModifier>) {
    setModifiers((prev) => prev.map((m) => (m.key === key ? { ...m, ...patch } : m)));
  }

  function addOption(mod: FormModifier, raw: string) {
    const value = raw.trim();
    setNewOptionFor(null);
    if (!value) return;
    const existing = mod.options.find((o) => o.toLocaleLowerCase() === value.toLocaleLowerCase());
    const options = existing ? mod.options : [...mod.options, value];
    const pick = existing ?? value;
    updateModifier(mod.key, {
      options,
      selected: options.filter((o) => mod.selected.includes(o) || o === pick),
    });
  }

  function submit() {
    if (!name.trim()) return toast.error("Give the product a name.");
    if (!price) {
      if (type === "modifiers" && active.length) setView("prices");
      return toast.error("Enter a price.");
    }
    if (type === "modifiers") {
      if (active.length === 0) return toast.error("Add a modifier, or switch to Simple.");
      const empty = modifiers.find((m) => m.selected.length === 0);
      if (empty) return toast.error(`Pick at least one ${empty.name || "option"}, or remove it.`);
      if (combos.length > MAX_COMBINATIONS) return toast.error(`That's ${combos.length} combinations — split it into separate products.`);
      if (summary.off === combos.length) return toast.error("Every combination is switched off — leave at least one on sale.");
    }

    const formData = new FormData(formRef.current ?? undefined);
    const withModifiers = type === "modifiers";
    const allLinks = linkDraft.trim() ? [...links, { key: "draft", url: linkDraft.trim(), note: "" }] : links;

    startTransition(async () => {
      try {
        const result = await saveProductAction({
          productId,
          name,
          description,
          price,
          modifiers: withModifiers ? active.map((m) => ({ modifierId: m.modifierId, name: m.name, values: m.selected })) : [],
          combinations: withModifiers
            ? combos.flatMap((values) => {
                const o = overrides[overrideKey(active, values)];
                return o ? [{ values, price: o.price || null, isSold: o.isSold }] : [];
              })
            : [],
          sourceLinks: allLinks.map((l) => ({ url: l.url, note: l.note || null })),
          tags,
          imageUrls: formData.getAll("imageUrls").map(String),
          removedImageIds: formData.getAll("removedImageIds").map(String),
        });
        if (result?.error) toast.error(result.error);
      } catch (e) {
        unstable_rethrow(e);
        toast.error("Couldn't save the product. Check your connection and try again.");
      }
    });
  }

  const inPrices = view === "prices";

  return (
    <Screen>
      {inPrices ? (
        <TopBar title="Prices" subtitle={`${name.trim() || "New product"} · ${active.map((m) => m.name).join(" × ")}`} onBack={() => setView("form")} />
      ) : (
        <TopBar title={title} backHref={backHref} />
      )}

      <ScrollBody>
        <div className={cn(inPrices && "hidden")}>
          {banner}
          <form
            ref={formRef}
            onSubmit={(e) => {
              e.preventDefault();
              submit();
            }}
            className="grid gap-5 px-5 pt-4 pb-8"
          >
            <Field label="Photos" hint="The first one is the cover.">
              <ImageUploadField initialImages={initial.images} />
            </Field>

            <Field label="Name" required>
              <Input value={name} onChange={(e) => setName(e.target.value)} icon="package" autoComplete="off" placeholder="Denim jacket" />
            </Field>

            <Field label="Tags" hint={tags.length || tagSuggestions.length ? undefined : "Group the catalog — e.g. Skincare, Korean. Enter adds one."}>
              <TagInput value={tags} onChange={setTags} icon="tag" placeholder={tags.length ? "Add another" : "Add a tag"} />
            </Field>
            {tagSuggestions.length > 0 ? (
              <div className="-mt-3 flex flex-wrap gap-1.5" aria-label="Suggested tags">
                {tagSuggestions.map((t) => (
                  <button
                    key={t}
                    type="button"
                    onClick={() => setTags((prev) => [...prev, t])}
                    className="inline-flex h-8 cursor-pointer items-center gap-1 rounded-full border border-dashed border-line-strong px-3 font-ui text-small text-text-muted transition-[background-color,scale] duration-fast ease-standard hover:bg-surface-hover active:scale-95 active:bg-surface-hover"
                  >
                    <Icon name="plus" size={13} />
                    {t}
                  </button>
                ))}
              </div>
            ) : null}

            <div className="grid gap-1.5">
              <span className="font-mono text-label tracking-label uppercase text-text-muted">Type</span>
              <SegmentedControl
                options={[
                  { value: "simple", label: "Simple" },
                  { value: "modifiers", label: "With modifiers" },
                ]}
                value={type}
                onChange={(next) => {
                  setType(next);
                  if (next === "modifiers" && modifiers.length === 0) setPickerOpen(true);
                }}
              />
              <p className="font-ui text-small text-text-faint">
                {type === "simple"
                  ? "One price. Nothing to pick when it goes on an order."
                  : "The team picks one option from each when it goes on an order. Each combination can have its own price."}
              </p>
            </div>

            {type === "simple" ? (
              <Field label="Price" required>
                <Input
                  value={price}
                  onChange={(e) => setPrice(cleanPriceInput(e.target.value))}
                  inputMode="decimal"
                  icon="coins"
                  suffix="MMK"
                  placeholder="15000"
                />
              </Field>
            ) : (
              <>
                <section className="grid gap-2.5">
                  <span className="font-mono text-label tracking-label uppercase text-text-muted">Modifiers</span>
                  {modifiers.map((mod) => {
                    const store = storeModifiers.find((s) => s.id === mod.modifierId);
                    return (
                      <div key={mod.key} className="grid gap-3 rounded-md border border-line-hairline bg-surface-card p-3.5">
                        <div className="flex items-center justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-ui text-body-strong text-text-strong">{mod.name}</p>
                            <p className="font-ui text-small text-text-faint">
                              {mod.selected.length} of {mod.options.length} {store ? "store options" : "options"}
                              {store ? "" : " · new modifier"}
                            </p>
                          </div>
                          <IconButton
                            icon="x"
                            label={`Remove ${mod.name}`}
                            size="icon"
                            onClick={() => setModifiers((prev) => prev.filter((m) => m.key !== mod.key))}
                          />
                        </div>
                        <div className="flex flex-wrap gap-2">
                          {mod.options.length > 0 ? (
                            <OptionChips
                              multi
                              className="contents"
                              options={mod.options}
                              value={mod.selected}
                              onChange={(next) =>
                                updateModifier(mod.key, { selected: mod.options.filter((o) => (next as string[]).includes(o)) })
                              }
                            />
                          ) : null}
                          {newOptionFor === mod.key ? (
                            <Input
                              autoFocus
                              className="h-9 w-40 rounded-full"
                              aria-label={`New ${mod.name} option`}
                              placeholder={mod.options.length ? "New option" : "First option"}
                              onBlur={(e) => addOption(mod, e.target.value)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter") {
                                  e.preventDefault();
                                  addOption(mod, e.currentTarget.value);
                                  setNewOptionFor(mod.key);
                                  e.currentTarget.value = "";
                                }
                                if (e.key === "Escape") setNewOptionFor(null);
                              }}
                            />
                          ) : (
                            <button
                              type="button"
                              onClick={() => setNewOptionFor(mod.key)}
                              className="inline-flex h-9 cursor-pointer items-center gap-1.5 rounded-full border border-dashed border-line-strong px-3.5 font-ui text-small-strong text-text-muted transition-[background-color,scale] duration-fast ease-standard hover:bg-surface-hover active:scale-95 active:bg-surface-hover"
                            >
                              <Icon name="plus" size={14} />
                              New
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                  <button
                    type="button"
                    onClick={() => setPickerOpen(true)}
                    className="flex items-center justify-center gap-2 rounded-md border border-dashed border-line-strong py-2.5 font-ui text-small-strong text-text-strong transition-[background-color,scale] duration-fast ease-standard hover:bg-surface-hover active:scale-[0.985] active:bg-surface-hover"
                  >
                    <Icon name="plus" size={15} />
                    Add modifier
                  </button>
                </section>

                {active.length > 0 ? (
                  <div className="grid gap-1.5">
                    <span className="font-mono text-label tracking-label uppercase text-text-muted">
                      Prices <span className="text-text-strong">*</span>
                    </span>
                    <button
                      type="button"
                      onClick={() => setView("prices")}
                      className="flex cursor-pointer items-center gap-3 rounded-md border border-line-strong bg-surface-card p-3.5 text-left transition-[background-color,scale] duration-fast ease-standard hover:bg-surface-hover active:scale-[0.985] active:bg-surface-hover"
                    >
                      <span className="flex min-w-0 flex-1 flex-col gap-0.5">
                        <span className="font-ui text-metric-md tracking-metric text-text-strong tabular-nums">
                          {formatPriceRange(summary.range) ?? "Set prices"}
                        </span>
                        <span className="font-ui text-small text-text-faint">
                          {combos.length} combination{combos.length === 1 ? "" : "s"}
                          {summary.off ? ` · ${summary.off} not sold` : ""}
                          {!price ? " · needs a base price" : ""}
                        </span>
                      </span>
                      <span className="font-ui text-small-strong text-text-strong">Edit</span>
                      <span className="text-text-muted">
                        <Icon name="chevron-right" size={18} />
                      </span>
                    </button>
                  </div>
                ) : null}
              </>
            )}

            <div className="h-px bg-line-hairline" />

            <Field label="Description">
              <Textarea
                rows={3}
                value={description}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Colour, fabric, fit — anything the customer should know"
              />
            </Field>

            <SourceLinksField links={links} onChange={setLinks} draft={linkDraft} onDraftChange={setLinkDraft} />
          </form>
          {after}
        </div>

        {inPrices ? (
          <PricesEditor
            modifiers={active}
            basePrice={price}
            onBasePriceChange={setPrice}
            overrides={overrides}
            onOverridesChange={setOverrides}
          />
        ) : null}
      </ScrollBody>

      <Foot padded>
        {inPrices ? (
          <div className="grid gap-2.5">
            <div className="flex items-baseline justify-between gap-3">
              <span className="font-ui text-small text-text-faint">
                {combos.length - summary.off} sold{summary.off ? ` · ${summary.off} off` : ""}
              </span>
              <span className="font-ui text-body-strong text-text-strong tabular-nums">{formatPriceRange(summary.range) ?? "No price yet"}</span>
            </div>
            <Button full size="lg" type="button" onClick={() => setView("form")}>
              Done
            </Button>
          </div>
        ) : (
          <Button full size="lg" type="button" icon="check" disabled={pending} onClick={submit}>
            {pending ? "Saving…" : productId ? "Save changes" : "Save product"}
          </Button>
        )}
      </Foot>

      <ModifierPicker
        open={pickerOpen}
        onOpenChange={setPickerOpen}
        storeModifiers={storeModifiers}
        addedIds={modifiers.flatMap((m) => (m.modifierId ? [m.modifierId] : []))}
        addedNames={modifiers.map((m) => m.name)}
        onPick={(m) =>
          setModifiers((prev) => [...prev, { key: crypto.randomUUID(), modifierId: m.id, name: m.name, options: m.options, selected: [] }])
        }
        onCreate={(modName) => {
          const key = crypto.randomUUID();
          setModifiers((prev) => [...prev, { key, name: modName, options: [], selected: [] }]);
          setNewOptionFor(key);
        }}
      />
    </Screen>
  );
}
