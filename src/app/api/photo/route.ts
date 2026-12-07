import { requireUser } from "@/lib/auth";

/**
 * Same-origin copy of one of the active Store's product photos, for the buy
 * sheet's "Save photo" (src/lib/save-photo.ts). The browser tries R2 directly
 * first; this is only the fallback for when R2 won't answer a cross-origin
 * fetch, which would otherwise leave the Supplier with no way to get the
 * file into a shopping app's image search.
 *
 * Not an open proxy: signed-in only, and only URLs under R2_PUBLIC_URL in
 * the viewer's own Store's prefix (keys are `{organizationId}/…`, see
 * buildImageKey in src/lib/storage.ts).
 */
export async function GET(request: Request) {
  const user = await requireUser();
  const url = new URL(request.url).searchParams.get("url") ?? "";
  const base = process.env.R2_PUBLIC_URL;
  if (!base || !url.startsWith(`${base}/${user.organizationId}/`) || url.includes("..")) {
    return new Response("Not found", { status: 404 });
  }

  const upstream = await fetch(url);
  if (!upstream.ok || !upstream.body) return new Response("Not found", { status: 404 });

  const type = upstream.headers.get("content-type") ?? "application/octet-stream";
  if (!type.startsWith("image/")) return new Response("Not found", { status: 404 });
  return new Response(upstream.body, {
    headers: { "content-type": type, "cache-control": "private, max-age=3600" },
  });
}
