"use client";

import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Sheet, SheetBody, SheetContent, SheetFooter, SheetHeader } from "@/components/ui/sheet";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { QtyDial } from "@/components/ui/qty-dial";
import { ImageViewer } from "@/components/ui/image-viewer";
import { PhotoGallery } from "@/components/ui/photo-gallery";
import { CheckboxField } from "@/components/ui/checkbox";
import { Textarea } from "@/components/ui/textarea";
import { Icon, type IconName } from "@/components/icon";
import { boughtOf, byCombination, setBought, unitsBought, type DraftPurchase, type CombinationDemand } from "@/lib/draft-purchase";
import { savePhoto } from "@/lib/save-photo";
import { shortUrl } from "@/lib/source-links";
import { cn } from "@/lib/utils";
import { PICKABLE_REASONS, UNSOURCED_REASON_LABEL, type UnsourcedReason } from "@/lib/unsourced";
import type { PurchaseGroup } from "./query";

type Step = "product" | "links" | "reason";

/** What "Can't source" hands to Support. */
export interface HandOver {
  /** The chosen lines, with how many of each were bought and so stay. */
  lines: { orderItemId: string; keep: number }[];
  reason: UnsourcedReason;
  note: string;
  /** The bought counts on screen, to keep; null when none were set. */
  draft: DraftPurchase | null;
  /** True when nothing of this Product is left to deal with. */
  all: boolean;
}

/** One customer's line, and how many of it haven't been bought. */
type UnboughtLine = PurchaseGroup["breakdown"][number] & { left: number };

const PRESS = "transition-[scale,background-color] duration-fast ease-standard";

/**
 * The Purchase Queue's buy sheet (docs/adr/0013-unsourced-and-buy-sheet.md):
 * one Product, with everything needed to find and buy it — every photo
 * (save one for a shopping app's image search), every Source Link, its
 * name to copy, and a counter per Combination for how many were bought.
 * "Mark bought" keeps those counts (docs/adr/0014-draft-purchase.md) and
 * closes; "Can't source" hands the lines they pick to Support.
 *
 * The sheet's step is local: switching product always starts back on the
 * product step (the parent keys this on the product id).
 */
export function BuySheet({
  group,
  position,
  count,
  draft,
  hasNext,
  openedLinks,
  onLinkOpened,
  onDraftChange,
  onNext,
  onClose,
  onSendToSupport,
  notice,
}: {
  group: PurchaseGroup;
  /** 1-based place in the list as it was shown, for "3 of 12". */
  position: number;
  count: number;
  draft: DraftPurchase;
  hasNext: boolean;
  /** Links opened this visit, so the Supplier can see which sellers they
   *  already checked. */
  openedLinks: ReadonlySet<string>;
  onLinkOpened: (url: string) => void;
  /** Saves the new draft and closes the sheet. */
  onDraftChange: (draft: DraftPurchase) => void;
  onNext: () => void;
  onClose: () => void;
  /** Resolves true when handed over (the parent moves on if that was all of
   *  it), false when it failed. */
  onSendToSupport: (handOver: HandOver) => Promise<boolean>;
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

  const boughtBefore = unitsBought(draft, group.breakdown);
  // What's been dialled, by Combination. Untouched ones show what's in the
  // draft, or else everything: getting it all is the usual outcome.
  const [dialled, setDialled] = useState<Record<string, number>>({});
  const combinations = byCombination(group.breakdown).map((c) => ({
    ...c,
    bought: Math.min(dialled[c.label] ?? (boughtBefore > 0 ? unitsBought(draft, c.lines) : c.needed), c.needed),
  }));
  const bought = combinations.reduce((n, c) => n + c.bought, 0);

  const nextDraft = combinations.reduce((next, c) => setBought(next, c.lines, c.bought), draft);

  // What Can't source offers: whatever isn't bought. The counters only count
  // once set; untouched, they're a suggestion and nothing is bought yet.
  const counted = boughtBefore > 0 || Object.keys(dialled).length > 0;
  const unbought: UnboughtLine[] = byCombination(group.breakdown)
    .flatMap((c) => c.lines)
    .map((l) => ({ ...l, left: l.qty - (counted ? boughtOf(nextDraft, l) : 0) }))
    .filter((l) => l.left > 0);
  const [leftOut, setLeftOut] = useState<ReadonlySet<string>>(new Set());
  const chosen = unbought.filter((l) => !leftOut.has(l.orderItemId));
  const units = chosen.reduce((n, l) => n + l.left, 0);

  const title = step === "links" ? "Where to buy" : step === "reason" ? "Can't source it?" : group.productName;
  const eyebrow = step === "product" ? `${position} of ${count} · ${group.orderCount} ${group.orderCount === 1 ? "order" : "orders"}` : group.productName;

  async function send() {
    setSending(true);
    const all = chosen.length === unbought.length;
    const ok = await onSendToSupport({
      lines: chosen.map((l) => ({ orderItemId: l.orderItemId, keep: l.qty - l.left })),
      reason,
      note,
      draft: counted ? nextDraft : null,
      all,
    });
    setSending(false);
    if (!ok || all) return;
    setStep("product");
    setDialled({});
    setLeftOut(new Set());
    setNote("");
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
            <ProductStep
              group={group}
              combinations={combinations}
              onBought={(label, n) => setDialled((prev) => ({ ...prev, [label]: n }))}
              onShowLinks={() => setStep("links")}
              onLinkOpened={onLinkOpened}
            />
          ) : step === "links" ? (
            <LinksStep group={group} openedLinks={openedLinks} onLinkOpened={onLinkOpened} />
          ) : (
            <ReasonStep lines={unbought} leftOut={leftOut} onLeftOut={setLeftOut} reason={reason} onReason={setReason} note={note} onNote={setNote} disabled={sending} />
          )}
        </SheetBody>

        <SheetFooter className="grid gap-2">
          {step === "reason" ? (
            <>
              <Button full icon="send" onClick={send} disabled={sending || units === 0}>
                {sending ? "Sending…" : units === 0 ? "Pick at least one" : `Send ${units} to Support`}
              </Button>
              <Button full variant="secondary" onClick={() => setStep("product")} disabled={sending}>
                Back
              </Button>
            </>
          ) : (
            <>
              <Button full icon="check" onClick={() => onDraftChange(nextDraft)} disabled={bought === 0}>
                {boughtBefore > 0 ? `Update to ${bought} bought` : `Mark ${bought} bought`}
              </Button>
              <div className="grid grid-cols-2 gap-2">
                {boughtBefore > 0 ? (
                  <Button full variant="secondary" icon="minus" onClick={() => onDraftChange(setBought(draft, group.breakdown, 0))}>
                    Remove
                  </Button>
                ) : (
                  <Button full variant="secondary" onClick={hasNext ? onNext : onClose}>
                    {hasNext ? "Skip" : "Close"}
                  </Button>
                )}
                <Button full variant="danger" disabled={unbought.length === 0} onClick={() => setStep("reason")}>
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
  combinations,
  onBought,
  onShowLinks,
  onLinkOpened,
}: {
  group: PurchaseGroup;
  combinations: (CombinationDemand & { bought: number })[];
  onBought: (label: string, bought: number) => void;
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
  const short = combinations.reduce((n, c) => n + c.needed - c.bought, 0);

  return (
    <div className="grid gap-4">
      {/* Short, so the counters below are on screen without scrolling. */}
      <PhotoGallery
        images={group.images}
        name={group.productName}
        current={current}
        onCurrent={setCurrent}
        onOpen={setViewing}
        aspect="aspect-[5/2]"
      />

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
        <h3 className="mb-1.5 font-mono text-label tracking-label uppercase text-text-faint">How many did you buy?</h3>
        <ul className="list-none rounded-sm border border-line-hairline bg-surface-card px-3">
          {combinations.map((c, i) => (
            <li key={c.label} className={cn("flex items-center gap-3 py-2.5", i > 0 && "border-t border-line-hairline")}>
              <div className="min-w-0 flex-1">
                <div className="font-ui text-body-strong break-words text-text-strong">{c.label}</div>
                <div className="font-ui text-small text-text-muted [font-variant-numeric:tabular-nums]">{c.needed} needed</div>
              </div>
              <QtyDial value={c.bought} onChange={(n) => onBought(c.label, n)} min={0} max={c.needed} label={`${c.label} bought`} />
            </li>
          ))}
        </ul>
        {short > 0 ? (
          <p className="mt-1.5 font-ui text-small text-text-muted">
            {short} short: {short === 1 ? "it stays" : "they stay"} on the list.
          </p>
        ) : null}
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
  lines,
  leftOut,
  onLeftOut,
  reason,
  onReason,
  note,
  onNote,
  disabled,
}: {
  /** Everything not bought; each can be ticked on or off. */
  lines: UnboughtLine[];
  leftOut: ReadonlySet<string>;
  onLeftOut: (ids: ReadonlySet<string>) => void;
  reason: UnsourcedReason;
  onReason: (r: UnsourcedReason) => void;
  note: string;
  onNote: (n: string) => void;
  disabled: boolean;
}) {
  const none = lines.every((l) => leftOut.has(l.orderItemId));

  function toggle(id: string) {
    const next = new Set(leftOut);
    if (!next.delete(id)) next.add(id);
    onLeftOut(next);
  }

  return (
    <div className="grid gap-3">
      {lines.length > 1 ? (
        <section>
          <div className="mb-1 flex items-center justify-between">
            <h3 className="font-mono text-label tracking-label uppercase text-text-faint">Which ones?</h3>
            <Button
              size="sm"
              variant="ghost"
              disabled={disabled}
              onClick={() => onLeftOut(none ? new Set() : new Set(lines.map((l) => l.orderItemId)))}
            >
              {none ? "Pick all" : "Pick none"}
            </Button>
          </div>
          <ul className="list-none rounded-sm border border-line-hairline bg-surface-card px-3">
            {lines.map((l, i) => (
              <li key={l.orderItemId} className={cn(i > 0 && "border-t border-line-hairline")}>
                <CheckboxField
                  className="flex min-h-12 w-full gap-3"
                  checked={!leftOut.has(l.orderItemId)}
                  disabled={disabled}
                  onCheckedChange={() => toggle(l.orderItemId)}
                >
                  <span className="min-w-0 flex-1 truncate">{l.customer}</span>
                  {l.selection ? <span className="font-mono text-code text-text-muted">{l.selection}</span> : null}
                  <span className="min-w-[26px] text-right font-ui text-small-strong text-text-strong [font-variant-numeric:tabular-nums]">
                    ×{l.left}
                  </span>
                </CheckboxField>
              </li>
            ))}
          </ul>
        </section>
      ) : null}
      <p className="font-ui text-small text-text-muted">
        Nothing is cancelled: Support talks to the customer, then sends it back to buy or cancels it.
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
