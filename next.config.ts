import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  experimental: {
    // Every (dashboard) route renders per request, and by default the client
    // keeps none of them (`dynamic: 0`): tapping back to a tab you left a
    // moment ago re-fetched it and flashed its skeleton again. Keeping a
    // visited screen for 30s makes tab-hopping and back-taps instant.
    //
    // Safe for our own writes: every Server Action revalidates what it
    // changed (revalidatePath), which clears this cache. What it does delay
    // is a *teammate's* change showing up on a screen you revisit within the
    // window — up to 30s — which is why this stays short.
    staleTimes: {
      dynamic: 30,
    },
  },
};

export default nextConfig;
