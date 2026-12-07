"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Icon } from "@/components/icon";
import { InstallGuideSheet } from "@/components/install-guide-sheet";
import { useInstall } from "@/components/use-install";
import { cn } from "@/lib/utils";

const COPY = {
  ios: { title: "Install SuSeeOS", sub: "Full screen, one tap from home", cta: "Install" },
  android: { title: "Install SuSeeOS", sub: "Full screen, one tap from home", cta: "Install" },
  "ios-inapp": { title: "Open in Safari to install", sub: "This app’s browser can’t install it", cta: "How" },
  "android-inapp": { title: "Open in Chrome to install", sub: "This app’s browser can’t install it", cta: "How" },
} as const;

/**
 * Persistent "install the app" card under every tab screen's TopBar (mounted
 * by TopBar in `brand` mode) and at the top of /login — the first screen most
 * people see, and the one they'd otherwise bookmark in the browser instead.
 * Shown on phones whenever the app is running in
 * a browser instead of from the home screen. No close button on purpose —
 * the browser-tab experience is the degraded one, so the nudge stays until
 * they install. Phones and tablets only: decided by device (UA + touch-first
 * pointer, see detectInstallPlatform), not window width, so a narrowed
 * desktop window never sees it and a tablet in landscape still does.
 *
 * Install goes as far as each platform allows: Chrome on Android opens its
 * native dialog (one tap); iOS has no such API, so it opens the guide sheet
 * pointing at Share → Add to Home Screen; in-app browsers are walked out to
 * a real browser first.
 */
export function InstallBanner({ className }: { className?: string }) {
  const { platform, canPrompt, install } = useInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (platform === null || platform === "installed" || platform === "desktop") return null;
  const copy = COPY[platform];
  const oneTap = platform === "android" && canPrompt;

  return (
    <>
      <div className={cn("mx-4 mt-3 flex shrink-0 items-center gap-3 rounded-md bg-surface-raised py-3 pr-3 pl-3.5", className)}>
        <span
          className="flex size-10 shrink-0 items-center justify-center rounded-sm border border-line-strong bg-surface-page text-text-strong"
          aria-hidden="true"
        >
          <Icon name="download" size={19} />
        </span>
        <div className="min-w-0 flex-1">
          <div className="truncate font-ui text-body-strong text-text-strong">{copy.title}</div>
          <div className="truncate font-ui text-small text-text-muted">{copy.sub}</div>
        </div>
        <Button size="sm" className="shrink-0" onClick={oneTap ? install : () => setGuideOpen(true)}>
          {copy.cta}
        </Button>
      </div>
      <InstallGuideSheet platform={platform} open={guideOpen} onOpenChange={setGuideOpen} />
    </>
  );
}
