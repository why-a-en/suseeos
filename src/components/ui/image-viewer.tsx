"use client";

import * as React from "react";
import { Dialog as DialogPrimitive } from "radix-ui";

import { IconButton } from "@/components/ui/icon-button";
import { cn } from "@/lib/utils";

/** Full-screen photo viewer — tap a thumbnail, see the picture properly.
 *
 *  The one modal in the kit that is *not* a bottom sheet: a photo wants the
 *  whole screen, not 88% of it under a drag handle. Still Radix Dialog
 *  underneath (same as Sheet), so focus trap, Esc, scroll lock and portal
 *  come for free. Sits at z-70, one layer above sheets, so it can open from
 *  inside one.
 *
 *  Paging is a native scroll-snap strip rather than a hand-rolled gesture
 *  handler: a horizontal swipe on a phone already does the right thing
 *  (momentum, snapping, rubber-banding) with zero JS, and the prev/next
 *  buttons and ←/→ keys just scroll that same strip. The counter reads its
 *  position back from scrollLeft, so all three inputs agree by construction.
 *
 *  Render it with `index` set to open at that image, `null` to close. The
 *  caller keeps only "which one it opened", never a separate boolean; paging
 *  inside the viewer is the viewer's own state and isn't reported back. */
export function ImageViewer({
  images,
  index,
  onIndexChange,
  title = "Photos",
}: {
  images: string[];
  /** Image to open at; `null` = closed. */
  index: number | null;
  /** Called with `null` when the viewer is dismissed. */
  onIndexChange: (index: number | null) => void;
  /** Accessible dialog name — not shown; the counter is the visible header. */
  title?: string;
}) {
  const open = index !== null && images.length > 0;
  return (
    <DialogPrimitive.Root open={open} onOpenChange={(next) => (next ? null : onIndexChange(null))}>
      {open ? <ViewerContent images={images} startIndex={Math.min(index ?? 0, images.length - 1)} title={title} /> : null}
    </DialogPrimitive.Root>
  );
}

function ViewerContent({
  images,
  startIndex,
  title,
}: {
  images: string[];
  startIndex: number;
  title: string;
}) {
  const stripRef = React.useRef<HTMLDivElement>(null);
  const [current, setCurrent] = React.useState(startIndex);
  const many = images.length > 1;

  // Land on the tapped image before first paint — scrolled after, the first
  // photo would flash and then slide away.
  React.useLayoutEffect(() => {
    const strip = stripRef.current;
    if (strip) strip.scrollLeft = startIndex * strip.clientWidth;
  }, [startIndex]);

  function goTo(target: number) {
    const strip = stripRef.current;
    if (!strip) return;
    const clamped = Math.max(0, Math.min(images.length - 1, target));
    strip.scrollTo({ left: clamped * strip.clientWidth, behavior: "smooth" });
  }

  function handleScroll() {
    const strip = stripRef.current;
    if (!strip || strip.clientWidth === 0) return;
    const next = Math.round(strip.scrollLeft / strip.clientWidth);
    if (next !== current) setCurrent(next);
  }

  return (
    <DialogPrimitive.Portal>
      <DialogPrimitive.Overlay
        className={cn(
          "fixed inset-0 z-70 bg-surface-page",
          "data-[state=open]:animate-scrim-in data-[state=closed]:animate-scrim-out",
        )}
      />
      <DialogPrimitive.Content
        aria-describedby={undefined}
        onKeyDown={(e) => {
          if (e.key === "ArrowRight") goTo(current + 1);
          if (e.key === "ArrowLeft") goTo(current - 1);
        }}
        className={cn(
          "fixed inset-0 z-70 flex flex-col outline-none",
          "data-[state=open]:animate-scrim-in data-[state=closed]:animate-scrim-out",
        )}
      >
        <DialogPrimitive.Title className="sr-only">{title}</DialogPrimitive.Title>

        <div className="flex shrink-0 items-center justify-between gap-2 px-3 pt-[max(env(safe-area-inset-top),12px)] pb-2">
          <span className="pl-2 font-mono text-label tracking-label uppercase text-text-muted [font-variant-numeric:tabular-nums]" aria-live="polite">
            {many ? `${current + 1} / ${images.length}` : null}
          </span>
          <DialogPrimitive.Close asChild>
            <IconButton icon="x" label="Close" />
          </DialogPrimitive.Close>
        </div>

        <div
          ref={stripRef}
          onScroll={handleScroll}
          className="flex min-h-0 flex-1 snap-x snap-mandatory overflow-x-auto overscroll-x-contain [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {images.map((src, i) => (
            <div key={`${src}-${i}`} className="flex w-full shrink-0 snap-center snap-always items-center justify-center px-3">
              {/* Remote R2 URL or a local blob: preview of any aspect ratio,
                  shown at its natural size up to the screen — next/image
                  wants known dimensions or a sized parent and buys nothing
                  for an already-uploaded photo. */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={src}
                alt={many ? `Photo ${i + 1} of ${images.length}` : "Photo"}
                draggable={false}
                className="max-h-full max-w-full rounded-sm object-contain select-none"
              />
            </div>
          ))}
        </div>

        <div className="box-content flex h-16 shrink-0 items-center justify-center gap-6 pb-[env(safe-area-inset-bottom)]">
          {many ? (
            <>
              <IconButton icon="chevron-left" label="Previous photo" variant="solid" disabled={current === 0} onClick={() => goTo(current - 1)} />
              <IconButton icon="chevron-right" label="Next photo" variant="solid" disabled={current === images.length - 1} onClick={() => goTo(current + 1)} />
            </>
          ) : null}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  );
}
