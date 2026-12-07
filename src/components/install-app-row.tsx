"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { SectionHeader } from "@/components/ui/section-header";
import { SettingRow } from "@/components/ui/setting-row";
import { Icon } from "@/components/icon";
import { InstallGuideSheet } from "@/components/install-guide-sheet";
import { useInstall } from "@/components/use-install";

/**
 * "Install app" for Settings — the same decision as the top-of-screen
 * InstallBanner (both read useInstall()), shown as a settings row:
 *
 * - **Installed**: a plain status row, not hidden — someone who already
 *   installed it should see that reflected here, not wonder whether the
 *   row disappearing means something went wrong.
 * - **Chrome's prompt in hand** (Android, or desktop Chrome/Edge): Install
 *   opens the native dialog directly.
 * - **Phones without it** (iOS always, in-app browsers, Android after a
 *   dismissal): Install opens the guide sheet with the platform's steps.
 * - **Desktop without a prompt**: nothing to offer, so nothing renders.
 *
 * Renders its own "App" SectionHeader rather than letting Settings place
 * one above it, precisely *because* of that last case: this is the only
 * thing in that section, so a header owned by the page would be left
 * hanging over nothing on most desktop browsers. Header and row appear and
 * disappear as one unit.
 */
export function InstallAppRow() {
  const { platform, canPrompt, install } = useInstall();
  const [guideOpen, setGuideOpen] = useState(false);

  if (platform === null) return null;

  if (platform === "installed") {
    return (
      <>
        <SectionHeader>App</SectionHeader>
        <SettingRow label="Install app">
          <span className="flex items-center gap-1.5 font-ui text-small text-text-faint">
            <Icon name="check" size={14} />
            Installed
          </span>
        </SettingRow>
      </>
    );
  }

  if (platform === "desktop" && !canPrompt) return null;

  const oneTap = canPrompt && (platform === "android" || platform === "desktop");

  return (
    <>
      <SectionHeader>App</SectionHeader>
      <SettingRow label="Install app">
        <Button size="sm" icon="download" onClick={oneTap ? install : () => setGuideOpen(true)} className="shrink-0">
          Install
        </Button>
      </SettingRow>
      {platform !== "desktop" ? <InstallGuideSheet platform={platform} open={guideOpen} onOpenChange={setGuideOpen} /> : null}
    </>
  );
}
