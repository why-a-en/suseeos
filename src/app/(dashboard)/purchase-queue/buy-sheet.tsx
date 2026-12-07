"use client";

import { useEffect, useRef, useState } from "react";
import { toast } from "sonner";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { ImageViewer } from "@/components/ui/image-viewer";
import { Textarea } from "@/components/ui/textarea";
import { Icon, type IconName } from "@/components/icon";
import { savePhoto } from "@/lib/save-photo";
import { shortUrl } from "@/lib/source-links";
import { cn } from "@/lib/utils";
import { PICKABLE_REASONS, UNSOURCED_REASON_LABEL, type UnsourcedReason } from "@/lib/unsourced";
import type { PurchaseGroup } from "./query";

type Step = "product" | "links" | "reason";

const PRESS = "transition-[scale,background-color] duration-fast ease-standard";
const HATCH = "repeating-linear-gradient(135deg, var(--surface-raised) 0 6px, var(--surface-sunken) 6px 12px)";

/** "Black ×3 · Cream ×1": the checked-out quantity per Combination, which is
 *  what the Supplier has to pick in the shop — who ordered it comes second. */
export function variantTally(group: PurchaseGroup): { label: string; qty: number }[] {
  const byLabel = new Map<string, number>();
  for (const line of group.breakdown) {
    const label = line.selection || "Any";
    byLabel.set(label, (byLabel.get(label) ?? 0) + line.qty);
  }
  return [...byLabel].map(([label, qty]) => ({ label, qty }));
}

/**
 * The Purchase Queue's buy sheet (docs/adr/0013-unsourced-and-buy-sheet.md):
 * one Product, with everything needed to find and buy it — every photo
 * (save one for a shopping app's image search), every Source Link, its
 * name to copy, and what to pick. "Add to purchase" puts it in the basket
 * and moves on to the next product; "Can't source" hands it to Support.
 *
 * The sheet's step is local: switching product always starts back on the
 * product step (the parent keys this on the product id).
 */
export function BuySheet({
  group,
  position,
  count,
  picked,
  hasNext,
  openedLinks,
  onLinkOpened,
  onAdd,
  onRemove,
  onNext,
  onClose,
  onSendToSupport,
  notice,
}: {
  group: PurchaseGroup;
  /** 1-based place in the list as it was shown, for "3 of 12". */
  position: number;
  count: number;
  picked: boolean;
  hasNext: boolean;
  /** Links opened this visit, so the Supplier can see which sellers they
   *  already checked. */
  openedLinks: ReadonlySet<string>;
  onLinkOpened: (url: string) => void;
  onAdd: () => void;
  onRemove: () => void;
  onNext: () => void;
  onClose: () => void;
  /** Resolves true when handed over (the parent then moves on), false when it
   *  failed and the sheet should stay put. */
  onSendToSupport: (reason: UnsourcedReason, note: string) => Promise<boolean>;
  /** What was just handed to Support, with its Undo. It lives inside the
   *  sheet rather than in a toast: the sheet is modal, so a toast behind it
   *  can't be tapped — and a tap aimed at its Undo lands on the button
   *  underneath. */
  notice?: { text: string; undoing: boolean; onUndo: () => void; onDismiss: () => void } | null;
}) {
  const [step, setStep] = useState<Step>("product");
  const [reason, setReason] = useState<UnsourcedReason>("sold_out");
  const [note, setNote] = useState("");
  const [sending, setSending] = useState(false);

  const units = group.totalQuantity;
  const title = step === "links" ? "Where to buy" : step === "reason" ? "Can't source it?" : group.productName;
  const eyebrow = step === "product" ? `${position} of ${count} · ${group.orderCount} ${group.orderCount === 1 ? "order" : "orders"}` : group.productName;

  async function send() {
    setSending(true);
    const ok = await onSendToSupport(reason, note);
    setSending(false);
    if (!ok) return;
  }

  return (
    <Sheet open onOpenChange={(open) => (open ? null : onClose())}>
      <SheetContent className="h-[88%]">
        <SheetHeader
          title={<span className="line-clamp-2 block">{title}</span>}
          eyebrow={eyebrow}
          onBack={step === "product" ? undefined : () => setStep("product")}
        />

        <SheetBody className="pt-1">
          {notice && step === "product" ? (
            <div role="status" className="mb-3 flex items-center gap-2 rounded-sm border border-line-strong bg-surface-raised py-1.5 pr-1.5 pl-3">
              <Icon name="check" size={15} />
              <span className="min-w-0 flex-1 font-ui text-small text-text-body">{notice.text}</span>
              <Button size="sm" variant="secondary" disabled={notice.undoing} onClick={notice.onUndo}>
                {notice.undoing ? "Undoing…" : "Undo"}
              </Button>
              <IconButton icon="x" label="Dismiss" size="icon-sm" onClick={notice.onDismiss} />
            </div>
          ) : null}
          {step === "product" ? (
            <ProductStep group={group} onShowLinks={() => setStep("links")} onLinkOpened={onLinkOpened} />
          ) : step === "links" ? (
            <LinksStep group={group} openedLinks={openedLinks} onLinkOpened={onLinkOpened} />
          ) : (
            <ReasonStep units={units} customers={group.orderCount} reason={reason} onReason={setReason} note={note} onNote={setNote} disabled={sending} />
          )}
        </SheetBody>

        <SheetFooter className="grid gap-2">
          {step === "reason" ? (
            <>
              <Button full icon="send" onClick={send} disabled={sending}>
                {sending ? "Sending…" : `Send ${units} to Support`}
              </Button>
              <Button full variant="secondary" onClick={() => setStep("product")} disabled={sending}>
                Back
              </Button>
            </>
          ) : (
            <>
              {picked ? (
                <Button full icon={hasNext ? "chevron-right" : "check"} onClick={hasNext ? onNext : onClose}>
                  {hasNext ? "Next product" : "Done"}
                </Button>
              ) : (
                <Button full icon="plus" onClick={onAdd}>
                  {hasNext ? "Add to purchase, next" : "Add to purchase"}
                </Button>
              )}
              <div className="grid grid-cols-2 gap-2">
                {picked ? (
                  <Button full variant="secondary" icon="minus" onClick={onRemove}>
                    Remove
                  </Button>
                ) : (
                  <Button full variant="secondary" onClick={hasNext ? onNext : onClose}>
                    {hasNext ? "Skip" : "Close"}
                  </Button>
                )}
                <Button full variant="danger" onClick={() => setStep("reason")}>
                  Can&apos;t source
                </Button>
              </div>
            </>
          )}
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}

function ProductStep({
  group,
  onShowLinks,
  onLinkOpened,
}: {
  group: PurchaseGroup;
  onShowLinks: () => void;
  onLinkOpened: (url: string) => void;
}) {
  const [current, setCurrent] = useState(0);
  const [viewing, setViewing] = useState<number | null>(null);
  const [saving, setSaving] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!copied) return;
    const t = setTimeout(() => setCopied(false), 2000);
    return () => clearTimeout(t);
  }, [copied]);

  async function save() {
    const url = group.images[current];
    if (!url) return;
    setSaving(true);
    try {
      const outcome = await savePhoto(url, `${group.productName}-${current + 1}`);
      if (outcome === "shared") toast.success("Photo ready", { description: "Use it with image search in your shopping app." });
      if (outcome === "downloaded") toast.success("Photo downloaded");
    } catch {
      toast.error("Couldn't get the photo", { description: "Tap the photo, then press and hold it to save it instead." });
    } finally {
      setSaving(false);
    }
  }

  async function copyName() {
    try {
      await navigator.clipboard.writeText(group.productName);
      setCopied(true);
    } catch {
      toast.error("Couldn't copy", { description: "Press and hold the product name to select it." });
    }
  }

  const links = group.sourceLinks;
  const tally = variantTally(group);

  return (
    <div className="grid gap-4">
      <Gallery images={group.images} name={group.productName} current={current} onCurrent={setCurrent} onOpen={setViewing} />

      <div className="grid grid-cols-3 gap-2">
        {links.length === 1 ? (
          <a href={links[0].url} target="_blank" rel="noreferrer" onClick={() => onLinkOpened(links[0].url)} className={toolClass()}>
            <Icon name="external-link" size={18} />
            Open link
          </a>
        ) : (
          <button type="button" className={toolClass(links.length === 0)} disabled={links.length === 0} onClick={onShowLinks}>
            <Icon name={links.length === 0 ? "link-2-off" : "link"} size={18} />
            {links.length === 0 ? "No link" : `${links.length} links`}
          </button>
        )}
        <button type="button" className={toolClass(group.images.length === 0)} disabled={group.images.length === 0 || saving} onClick={save}>
          <Icon name={group.images.length === 0 ? "image-off" : "download"} size={18} />
          {group.images.length === 0 ? "No photo" : saving ? "Getting…" : "Save photo"}
        </button>
        <button type="button" className={toolClass(false, copied)} onClick={copyName}>
          <Icon name={copied ? "check" : "copy"} size={18} />
          {copied ? "Copied" : "Copy name"}
        </button>
      </div>

      <section>
        <h3 className="mb-1.5 font-mono text-label tracking-label uppercase text-text-faint">Pick these</h3>
        <div className="flex flex-wrap gap-1.5">
          {tally.map((t) => (
            <span
              key={t.label}
              className="inline-flex items-center gap-1.5 rounded-xs border border-line-strong bg-surface-card px-2 py-1 font-mono text-code text-text-strong"
            >
              {t.label}
              <b className="font-ui font-bold [font-variant-numeric:tabular-nums]">×{t.qty}</b>
            </span>
          ))}
        </div>
      </section>

      <section>
        <h3 className="mb-1.5 font-mono text-label tracking-label uppercase text-text-faint">For</h3>
        <ul className="grid list-none rounded-sm border border-line-hairline bg-surface-sunken px-3 py-0.5">
          {group.breakdown.map((line, i) => (
            <li key={line.orderItemId} className={cn("py-2", i > 0 && "border-t border-line-hairline")}>
              <div className="flex items-center gap-2">
                <span className="min-w-0 flex-1 truncate font-ui text-small text-text-body">{line.customer}</span>
                {line.short ? <Tag>short</Tag> : null}
                {line.selection ? <span className="font-mono text-code text-text-muted">{line.selection}</span> : null}
                <span className="min-w-[26px] text-right font-ui text-small-strong text-text-strong [font-variant-numeric:tabular-nums]">×{line.qty}</span>
              </div>
              {line.retryNote ? (
                <p className="mt-1 flex items-start gap-1.5 font-ui text-small text-text-strong">
                  <Tag>retry</Tag>
                  <span className="min-w-0">Support: {line.retryNote}</span>
                </p>
              ) : null}
            </li>
          ))}
        </ul>
      </section>

      <ImageViewer images={group.images} index={viewing} onIndexChange={setViewing} title={group.productName} />
    </div>
  );
}

function Tag({ children }: { children: React.ReactNode }) {
  return (
    <span className="shrink-0 rounded-xs border border-line-strong px-1.5 font-mono text-label tracking-label uppercase text-text-muted">
      {children}
    </span>
  );
}

function toolClass(off = false, on = false) {
  return cn(
    "flex h-16 flex-col items-center justify-center gap-1 rounded-sm border font-ui text-small-strong no-underline outline-none",
    "focus-visible:shadow-[var(--focus-ring)]",
    PRESS,
    off
      ? "cursor-default border-dashed border-line-strong bg-transparent text-text-faint"
      : on
        ? "cursor-pointer border-transparent bg-accent text-accent-ink active:scale-95"
        : "cursor-pointer border-line-hairline bg-surface-card text-text-strong active:scale-95",
  );
}

/** Every photo, one at a time, as a native scroll-snap strip (the same
 *  approach as ImageViewer). The counter says which photo "Save photo" will
 *  save. Tapping a photo opens it full screen. The images keep the
 *  platform's long-press menu, so "Save image" works even if Save photo
 *  can't. */
function Gallery({
  images,
  name,
  current,
  onCurrent,
  onOpen,
}: {
  images: string[];
  name: string;
  current: number;
  onCurrent: (i: number) => void;
  onOpen: (i: number) => void;
}) {
  const strip = useRef<HTMLDivElement>(null);

  if (images.length === 0) {
    return (
      <div
        className="flex aspect-[4/3] w-full flex-col items-center justify-center gap-2 rounded-md border border-line-hairline text-text-faint"
        style={{ background: HATCH }}
      >
        <Icon name="image-off" size={22} />
        <span className="rounded-xs bg-surface-page px-1.5 font-ui text-small">No photos for this product</span>
      </div>
    );
  }

  function handleScroll() {
    const el = strip.current;
    if (!el || el.clientWidth === 0) return;
    const next = Math.round(el.scrollLeft / el.clientWidth);
    if (next !== current) onCurrent(next);
  }

  function goTo(i: number) {
    const el = strip.current;
    if (!el) return;
    el.scrollTo({ left: Math.max(0, Math.min(images.length - 1, i)) * el.clientWidth, behavior: "smooth" });
  }

  return (
    <div className="relative">
      <div
        ref={strip}
        onScroll={handleScroll}
        className="flex aspect-[4/3] w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-md border border-line-hairline bg-surface-sunken [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
      >
        {images.map((src, i) => (
          <button
            key={`${src}-${i}`}
            type="button"
            onClick={() => onOpen(i)}
            aria-label={`Open photo ${i + 1} of ${images.length}`}
            className="flex w-full shrink-0 cursor-zoom-in snap-center snap-always items-center justify-center outline-none focus-visible:shadow-[var(--focus-ring)]"
          >
            {/* eslint-disable-next-line @next/next/no-img-element -- remote R2 photo of unknown size; see ImageViewer */}
            <img
              src={src}
              alt={`${name}, photo ${i + 1}`}
              draggable={false}
              className="max-h-full max-w-full object-contain [-webkit-touch-callout:default]"
            />
          </button>
        ))}
      </div>
      {images.length > 1 ? (
        <>
          <span className="absolute top-2 right-2 rounded-full border border-line-hairline bg-surface-card px-2 font-mono text-label text-text-strong [font-variant-numeric:tabular-nums]">
            {current + 1} / {images.length}
          </span>
          <div className="mt-2 flex justify-center gap-1.5" aria-hidden="true">
            {images.map((src, i) => (
              <span
                key={`${src}-dot-${i}`}
                onClick={() => goTo(i)}
                className={cn("size-1.5 cursor-pointer rounded-full", i === current ? "bg-text-strong" : "bg-line-strong")}
              />
            ))}
          </div>
        </>
      ) : null}
    </div>
  );
}

/** Every Source Link, shown exactly as pasted with its note — no guessed
 *  platform name, since where something is sold is often unclear. */
function LinksStep({
  group,
  openedLinks,
  onLinkOpened,
}: {
  group: PurchaseGroup;
  openedLinks: ReadonlySet<string>;
  onLinkOpened: (url: string) => void;
}) {
  async function copy(url: string) {
    try {
      await navigator.clipboard.writeText(url);
      toast.success("Link copied");
    } catch {
      toast.error("Couldn't copy the link");
    }
  }

  return (
    <div className="grid gap-2">
      {group.sourceLinks.map((link, i) => {
        const opened = openedLinks.has(link.url);
        return (
          <div
            key={`${link.url}-${i}`}
            className={cn("flex items-start gap-2.5 rounded-sm border border-line-hairline p-2.5", opened ? "bg-surface-sunken" : "bg-surface-card")}
          >
            <span className="flex size-8 shrink-0 items-center justify-center rounded-sm border border-line-strong font-ui text-small-strong text-text-strong">
              {i + 1}
            </span>
            <a
              href={link.url}
              target="_blank"
              rel="noreferrer"
              onClick={() => onLinkOpened(link.url)}
              className={cn("min-w-0 flex-1 rounded-xs no-underline outline-none focus-visible:shadow-[var(--focus-ring)] active:opacity-70", PRESS)}
            >
              <span className="block font-ui text-small-strong break-all text-text-strong underline decoration-1 underline-offset-[3px]">
                {shortUrl(link.url)}
              </span>
              {link.note ? <span className="mt-1 block font-ui text-small text-text-body">{link.note}</span> : null}
              {opened ? (
                <span className="mt-1 flex items-center gap-1 font-ui text-small-strong text-text-strong">
                  <Icon name="check" size={13} />
                  Opened
                </span>
              ) : null}
            </a>
            <IconButton icon="copy" label="Copy link" size="icon-sm" onClick={() => copy(link.url)} />
          </div>
        );
      })}
      <p className="text-center font-ui text-small text-text-faint">Links open outside the app. The first one is the preferred seller.</p>
    </div>
  );
}

const REASON_ICON: Record<(typeof PICKABLE_REASONS)[number], IconName> = {
  sold_out: "box",
  not_found: "search",
  too_expensive: "coins",
  other: "ellipsis",
};

function ReasonStep({
  units,
  customers,
  reason,
  onReason,
  note,
  onNote,
  disabled,
}: {
  units: number;
  customers: number;
  reason: UnsourcedReason;
  onReason: (r: UnsourcedReason) => void;
  note: string;
  onNote: (n: string) => void;
  disabled: boolean;
}) {
  return (
    <div className="grid gap-3">
      <p className="font-ui text-small text-text-muted">
        {units === 1 ? "It goes" : customers === 1 ? `All ${units} go` : `All ${units} units for ${customers} orders go`} to Support. Nothing is
        cancelled: Support talks to the customer, then sends it back to buy or cancels it.
      </p>
      <div role="radiogroup" aria-label="Why can't you source it?" className="grid gap-1.5">
        {PICKABLE_REASONS.map((r) => {
          const on = r === reason;
          return (
            <button
              key={r}
              type="button"
              role="radio"
              aria-checked={on}
              disabled={disabled}
              onClick={() => onReason(r)}
              className={cn(
                "flex min-h-12 cursor-pointer items-center gap-3 rounded-sm border bg-surface-card px-3 text-left font-ui text-body text-text-strong outline-none",
                "focus-visible:shadow-[var(--focus-ring)] active:scale-[0.985]",
                PRESS,
                on ? "border-surface-invert shadow-[inset_0_0_0_1px_var(--color-surface-invert)]" : "border-line-hairline",
              )}
            >
              <span
                aria-hidden="true"
                className={cn("size-[18px] shrink-0 rounded-full border-line-strong", on ? "border-[5px] border-surface-invert" : "border-[1.5px]")}
              />
              <Icon name={REASON_ICON[r]} size={16} color="var(--color-text-muted)" />
              {UNSOURCED_REASON_LABEL[r]}
            </button>
          );
        })}
      </div>
      <Textarea
        aria-label="Note for Support"
        placeholder="Note for Support (optional): e.g. only Black left at every link"
        value={note}
        maxLength={500}
        disabled={disabled}
        onChange={(e) => onNote(e.target.value)}
      />
    </div>
  );
}
