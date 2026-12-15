import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Container builds (Dockerfile, DigitalOcean App Platform — see
  // docs/DEPLOY_DIGITALOCEAN.md) set NEXT_OUTPUT=standalone to get a
  // self-contained `.next/standalone/server.js` with only the traced
  // node_modules. Left unset on Vercel, which packages the build itself.
  output: process.env.NEXT_OUTPUT === "standalone" ? "standalone" : undefined,
  // Version-skew protection across a rolling deploy: a client still holding
  // the previous build's pages asks for assets tagged with *its* deployment
  // and gets a hard reload instead of a broken chunk. Vercel wires this up
  // itself; the container build passes the commit SHA in.
  deploymentId: process.env.DEPLOYMENT_VERSION || undefined,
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
