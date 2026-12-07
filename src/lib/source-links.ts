/** "Lazada", "TikTok Shop", … from a Source Link; the bare host otherwise.
 *  Display only — what's stored is the link itself. */
export function shopName(url: string): string {
  let host: string;
  try {
    host = new URL(url).hostname.replace(/^www\./, "");
  } catch {
    return url;
  }
  if (/(^|\.)lazada\./.test(host)) return "Lazada";
  if (/tiktok\.com$/.test(host)) return "TikTok Shop";
  if (/(^|\.)shopee\./.test(host)) return "Shopee";
  if (/(^|\.)taobao\.com$/.test(host)) return "Taobao";
  if (/(^|\.)1688\.com$/.test(host)) return "1688";
  if (/(^|\.)facebook\.com$/.test(host)) return "Facebook";
  return host;
}

/** The link without its scheme, for the line under the shop name. */
export function shortUrl(url: string): string {
  return url.replace(/^https?:\/\/(www\.)?/, "");
}

/** "Lazada · DenimCo Official", or just the shop when there's no note. */
export function sourceLinkLabel(link: { url: string; note?: string | null }): string {
  return link.note ? `${shopName(link.url)} · ${link.note}` : shopName(link.url);
}
