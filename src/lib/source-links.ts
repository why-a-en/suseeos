/** The link's own host ("s.lazada.com.mm", "m.facebook.com"), never a
 *  guessed platform name: where something is sold is often unclear — a
 *  short link, a Facebook post, a forwarded shop — so the app shows what was
 *  pasted and lets the note say the rest (docs/adr/0013-unsourced-and-buy-sheet.md).
 *  Display only — what's stored is the link itself. */
export function linkHost(url: string): string {
  try {
    return new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
}

/** The link without its scheme, for the line under the host. */
export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "");
}

/** A Source Link's name: its note when it has one ("DenimCo Official"),
 *  else its host. */
export function sourceLinkLabel(link: { url: string; note?: string | null }): string {
  return link.note || linkHost(link.url);
}
