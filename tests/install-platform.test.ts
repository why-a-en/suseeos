import { describe, expect, it } from "vitest";
import { detectInstallPlatform } from "@/lib/install-prompt";

const IOS_SAFARI =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1";
const IOS_CHROME =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/138.0.7204.156 Mobile/15E148 Safari/604.1";
const IOS_FACEBOOK =
  "Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 [FBAN/FBIOS;FBAV/520.0.0.38.101;FBBV/1]";
const IPAD_DESKTOP_UA =
  "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Safari/605.1.15";
const ANDROID_CHROME =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Mobile Safari/537.36";
const ANDROID_WEBVIEW =
  "Mozilla/5.0 (Linux; Android 14; Pixel 8; wv) AppleWebKit/537.36 (KHTML, like Gecko) Version/4.0 Chrome/138.0.0.0 Mobile Safari/537.36";
const DESKTOP_CHROME =
  "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/138.0.0.0 Safari/537.36";

describe("detectInstallPlatform", () => {
  it("treats a home-screen launch as installed, whatever the device", () => {
    expect(detectInstallPlatform(IOS_SAFARI, { standalone: true })).toBe("installed");
    expect(detectInstallPlatform(ANDROID_CHROME, { standalone: true })).toBe("installed");
  });

  it("guides iOS browsers that have Add to Home Screen", () => {
    expect(detectInstallPlatform(IOS_SAFARI, { standalone: false })).toBe("ios");
    expect(detectInstallPlatform(IOS_CHROME, { standalone: false })).toBe("ios");
  });

  it("recognises iPadOS behind its desktop UA by touch support", () => {
    expect(detectInstallPlatform(IPAD_DESKTOP_UA, { standalone: false, maxTouchPoints: 5 })).toBe("ios");
    expect(detectInstallPlatform(IPAD_DESKTOP_UA, { standalone: false, maxTouchPoints: 0 })).toBe("desktop");
  });

  it("sends in-app browsers out to a real browser first", () => {
    expect(detectInstallPlatform(IOS_FACEBOOK, { standalone: false })).toBe("ios-inapp");
    expect(detectInstallPlatform(ANDROID_WEBVIEW, { standalone: false })).toBe("android-inapp");
  });

  it("separates Android from desktop", () => {
    expect(detectInstallPlatform(ANDROID_CHROME, { standalone: false })).toBe("android");
    expect(detectInstallPlatform(DESKTOP_CHROME, { standalone: false })).toBe("desktop");
  });

  it("treats a touch-first device behind a desktop UA as a tablet, but not a mouse-driven one", () => {
    // Chrome on Android tablets requests the desktop site by default.
    expect(detectInstallPlatform(DESKTOP_CHROME, { standalone: false, coarsePointer: true })).toBe("android");
    expect(detectInstallPlatform(DESKTOP_CHROME, { standalone: false, coarsePointer: false })).toBe("desktop");
  });
});
