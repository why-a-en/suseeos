import { NextResponse, type NextRequest } from "next/server";
import { SESSION_COOKIE_NAME, SECURE_SESSION_COOKIE_NAME } from "@/lib/auth/constants";

// Cheap cookie-presence check only — not a real session validation (that
// needs a DB hit, which happens in the (dashboard) layout server component
// instead). See docs/TECH_STACK.md's architecture notes: keeps this simple
// and keeps the DB hit in one place rather than duplicated here too. (Next
// 16 runs Proxy on the Node.js runtime by default, so a DB call would work
// here now — this split is for separation of concerns, not a runtime
// limitation.)
//
// Deliberately does NOT bounce an already-logged-in visitor away from
// /login — that used to live here, keyed on cookie presence, and it caused
// a real redirect loop: a *stale* cookie (present, but no longer matching
// a session — e.g. after a DB reset) is "logged in" by this cheap check
// but not by requireUser()'s real one, so the two sides disagreed and
// bounced the browser between / and /login forever. The login page does
// that bounce itself now, using the same real check requireUser() uses, so
// there's exactly one source of truth for "is this session actually
// valid" instead of two that can disagree.
export function proxy(request: NextRequest) {
  const hasSessionCookie =
    request.cookies.has(SESSION_COOKIE_NAME) ||
    request.cookies.has(SECURE_SESSION_COOKIE_NAME);
  const { pathname } = request.nextUrl;
  // /invite/accept is the one route a visitor reaches with *no* session at
  // all — a brand-new invitee clicking the link in sendInvitationEmail
  // (docs/adr/0006-transactional-email.md). Gating it here the same way as
  // every other route would bounce them to /login before the page — the one
  // place that actually reads ?token= — ever renders, silently dropping it.
  //
  // The password-reset pair is public for the same reason: the person on
  // them is there precisely because they can't sign in
  // (docs/adr/0008-self-service-password-reset.md).
  //
  // /api/health is the uptime checker's target — it has no session to send,
  // and a 307-to-/login in place of a real 200/503 would make "the app is
  // fine" and "the app is down" both look identical from outside.
  //
  // /monitoring is next.config.ts's Sentry tunnelRoute — client-side error
  // reports proxied through this app's own domain (so an ad-blocker
  // targeting sentry.io doesn't silently eat them) come from a visitor who
  // may not have a session either, most obviously anyone hitting an error
  // on /login or /invite/accept itself.
  const isPublicRoute =
    pathname.startsWith("/login") ||
    pathname.startsWith("/invite/accept") ||
    pathname.startsWith("/forgot-password") ||
    pathname.startsWith("/reset-password") ||
    pathname.startsWith("/api/health") ||
    pathname.startsWith("/monitoring");

  if (!hasSessionCookie && !isPublicRoute) {
    const loginUrl = new URL("/login", request.url);
    loginUrl.searchParams.set("from", pathname);
    return NextResponse.redirect(loginUrl);
  }

  return NextResponse.next();
}

export const config = {
  // Everything except static assets, Next internals, and the PWA manifest/
  // icon files (manifest.ts; apple-icon-dark.png/apple-icon-light.png,
  // public/, referenced directly from layout.tsx's `icons` metadata). Those
  // have to be fetchable with no session cookie at all: Chrome's
  // installability check (and iOS reading the apple-touch-icon for "Add to
  // Home Screen") both run before anyone is logged in, and a redirect to
  // /login in place of the real JSON/PNG makes the manifest look broken —
  // no install prompt ever fires, silently, with no error anywhere to
  // notice.
  matcher: [
    "/((?!_next/static|_next/image|favicon.ico|manifest.webmanifest|apple-icon-dark.png|apple-icon-light.png|icons/).*)",
  ],
};
