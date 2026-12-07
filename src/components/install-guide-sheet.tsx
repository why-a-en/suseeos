"use client";

import { useState, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Icon, type IconName } from "@/components/icon";
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter } from "@/components/ui/sheet";

type Step = { text: ReactNode; icon?: IconName };

const B = ({ children }: { children: ReactNode }) => <strong className="font-semibold text-text-strong">{children}</strong>;

/** What to tap, per platform, when there's no one-tap install to offer:
 *
 * - iOS never has one — Apple keeps "Add to Home Screen" inside its own
 *   Share sheet, with no API for a page to start it. iOS 26's compact tab
 *   bar tucks Share behind the ••• button, hence the aside.
 * - In-app browsers (Facebook, Instagram, LINE…) can't install at all, so
 *   the steps get the page into a real browser first, with a Copy link
 *   fallback for apps that bury "Open in browser".
 * - Android only lands here when Chrome hasn't handed us its prompt (it was
 *   dismissed, or another browser) — every Android browser still has it in
 *   its menu. */
const STEPS: Record<"ios" | "ios-inapp" | "android" | "android-inapp", { title: string; steps: Step[]; note?: string }> = {
  ios: {
    title: "Add SuSeeOS to your Home Screen",
    steps: [
      { text: <>Tap <B>Share</B> in the browser toolbar (on newer iPhones it&rsquo;s under <B>•••</B>).</>, icon: "share" },
      { text: <>Scroll down and tap <B>Add to Home Screen</B>.</>, icon: "square-plus" },
      { text: <>Tap <B>Add</B>, then open SuSeeOS from your Home Screen.</> },
    ],
  },
  "ios-inapp": {
    title: "Open in Safari to install",
    steps: [
      { text: <>Tap the <B>•••</B> menu in this app&rsquo;s browser.</>, icon: "ellipsis" },
      { text: <>Choose <B>Open in Safari</B> (or <B>Open in browser</B>).</>, icon: "external-link" },
      { text: <>In Safari, tap <B>Install</B> at the top of the screen.</> },
    ],
    note: "No menu option? Copy the link and paste it into Safari.",
  },
  android: {
    title: "Install SuSeeOS",
    steps: [
      { text: <>Tap the <B>⋮</B> menu in your browser.</>, icon: "ellipsis-vertical" },
      { text: <>Choose <B>Install app</B> or <B>Add to Home screen</B>.</>, icon: "square-plus" },
      { text: <>Confirm, then open SuSeeOS from your home screen.</> },
    ],
    note: "Already installed? Open SuSeeOS from your home screen instead.",
  },
  "android-inapp": {
    title: "Open in Chrome to install",
    steps: [
      { text: <>Tap the <B>⋮</B> menu in this app&rsquo;s browser.</>, icon: "ellipsis-vertical" },
      { text: <>Choose <B>Open in Chrome</B> (or <B>Open in browser</B>).</>, icon: "external-link" },
      { text: <>In Chrome, tap <B>Install</B> at the top of the screen.</> },
    ],
    note: "No menu option? Copy the link and paste it into Chrome.",
  },
};

export function InstallGuideSheet({
  platform,
  open,
  onOpenChange,
}: {
  platform: keyof typeof STEPS;
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const [copied, setCopied] = useState(false);
  const { title, steps, note } = STEPS[platform];
  const inApp = platform === "ios-inapp" || platform === "android-inapp";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
    } catch {
      // Clipboard can be blocked in some in-app browsers; the steps above
      // still work, so there's nothing more useful to say.
    }
  }

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent>
        <SheetHeader title={title} />
        <SheetBody>
          <ol className="grid gap-4">
            {steps.map((step, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-surface-sunken font-mono text-small-strong text-text-faint">
                  {i + 1}
                </span>
                <p className="min-w-0 flex-1 pt-0.5 font-ui text-body text-text-body">{step.text}</p>
                {step.icon ? (
                  <span className="flex size-9 shrink-0 items-center justify-center rounded-sm bg-surface-raised text-text-strong" aria-hidden="true">
                    <Icon name={step.icon} size={17} />
                  </span>
                ) : null}
              </li>
            ))}
          </ol>
          {note ? <p className="mt-5 font-ui text-small text-text-faint">{note}</p> : null}
        </SheetBody>
        <SheetFooter>
          {inApp ? (
            <Button full variant="secondary" icon={copied ? "check" : "link"} onClick={copyLink}>
              {copied ? "Link copied" : "Copy link"}
            </Button>
          ) : null}
          <Button full onClick={() => onOpenChange(false)}>
            Got it
          </Button>
        </SheetFooter>
      </SheetContent>
    </Sheet>
  );
}
