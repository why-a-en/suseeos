"use client";

import { useRef } from "react";
import { Icon } from "@/components/icon";
import { cn } from "@/lib/utils";

const HATCH = "repeating-linear-gradient(135deg, var(--surface-raised) 0 6px, var(--surface-sunken) 6px 12px)";

/** Every photo, one at a time, as a native scroll-snap strip (the same
 *  approach as ImageViewer). Which photo is on screen is controlled, so a
 *  caller can act on it (the buy sheet's Save photo). Tapping a photo opens
 *  it full screen. The images keep the platform's long-press menu, so
 *  "Save image" works even where a Save button can't. */
export function PhotoGallery({
  images,
  name,
  current,
  onCurrent,
  onOpen,
  aspect = "aspect-[4/3]",
}: {
  images: string[];
  name: string;
  current: number;
  onCurrent: (i: number) => void;
  onOpen: (i: number) => void;
  /** The frame's shape, as an aspect-ratio class. */
  aspect?: string;
}) {
  const strip = useRef<HTMLDivElement>(null);

  if (images.length === 0) {
    return (
      <div
        className={cn("flex w-full flex-col items-center justify-center gap-2 rounded-md border border-line-hairline text-text-faint", aspect)}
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
        className={cn(
          "flex w-full snap-x snap-mandatory overflow-x-auto overscroll-x-contain rounded-md border border-line-hairline bg-surface-sunken [scrollbar-width:none] [&::-webkit-scrollbar]:hidden",
          aspect,
        )}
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
