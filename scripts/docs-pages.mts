/**
 * Builds a readable HTML page for each Markdown doc, to publish as a
 * claude.ai artifact. The Markdown in the repo stays the source of truth;
 * these pages are a view of it and are regenerated, never edited by hand.
 *
 *   pnpm tsx scripts/docs-pages.mts <out-dir> [docs/a.md docs/b.md …]
 *
 * With no doc paths it builds every .md doc listed in docs/pages.json. Each
 * page embeds its Markdown and renders it in the browser (marked, plus
 * mermaid for diagrams), so this script needs no dependencies.
 *
 * docs/pages.json maps a doc's repo path to its published artifact. Links
 * between docs point at the artifact when one exists, otherwise at the file
 * on GitHub — so publish new pages, record their urls there, then rebuild
 * and republish once so their links resolve.
 */
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, posix } from "node:path";

const REPO_URL = "https://github.com/why-a-en/suseeos/blob/dev";
const MARKED = "https://cdn.jsdelivr.net/npm/marked@15.0.12/lib/marked.umd.js";
const MERMAID = "https://cdn.jsdelivr.net/npm/mermaid@11.4.1/dist/mermaid.min.js";

type Manifest = Record<string, { title: string; url?: string; slug?: string }>;

const root = execFileSync("git", ["rev-parse", "--show-toplevel"], { encoding: "utf8" }).trim();
const manifest: Manifest = JSON.parse(readFileSync(join(root, "docs/pages.json"), "utf8"));

const [outDir, ...args] = process.argv.slice(2);
if (!outDir) {
  console.error("usage: docs-pages.mts <out-dir> [doc paths…]");
  process.exit(1);
}
// pages.json also lists diagram sources (docs/diagrams/*.json) so links to
// them resolve to their published page; Archify renders those, not this.
const paths = args.length ? args : Object.keys(manifest).filter((p) => p.endsWith(".md"));

function kindOf(path: string): string {
  if (path === "docs/README.md") return "Docs index";
  if (path.endsWith("/_template.md")) return "Template";
  if (path.startsWith("docs/features/")) return "Feature";
  if (path.startsWith("docs/adr/")) return "Decision record";
  if (path.startsWith("docs/plans/")) return "Plan";
  if (path.startsWith("docs/research/")) return "Research";
  if (path === "CONTEXT.md") return "Glossary";
  return "Reference";
}

function lastUpdated(path: string): string {
  const day = execFileSync("git", ["log", "-1", "--format=%as", "--", path], { cwd: root, encoding: "utf8" }).trim();
  return day || "not committed yet";
}

const escapeHtml = (s: string) =>
  s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);

/** HTML comments are invisible once rendered, but in a template they ARE
 *  the instructions — show them as notes. A comment alone on its lines
 *  becomes a block; one inside a line (a table cell) stays inline. */
function showComments(md: string): string {
  return md
    .replace(/^[ \t]*<!--([\s\S]*?)-->[ \t]*$/gm, (_, t: string) => `<div class="note">${escapeHtml(t.trim().replace(/\s+/g, " "))}</div>`)
    .replace(/<!--([\s\S]*?)-->/g, (_, t: string) => `<span class="note">${escapeHtml(t.trim())}</span>`);
}

/** A published page has nothing beside it to load `./diagrams/x.svg` from,
 *  so a relative SVG image is embedded in the page itself. On GitHub the
 *  same Markdown loads the committed file. */
function embedImages(md: string, from: string): string {
  return md.replace(/!\[([^\]]*)\]\((\.{1,2}\/[^)\s]+\.svg)\)/g, (whole, alt: string, rel: string) => {
    const file = join(root, posix.dirname(from), rel);
    if (!existsSync(file)) {
      console.warn(`${from}: image ${rel} not found, left as is`);
      return whole;
    }
    return `![${alt}](data:image/svg+xml;base64,${readFileSync(file).toString("base64")})`;
  });
}

/** Where a relative link in `from` should go once published. */
function linkTable(): Record<string, string> {
  const table: Record<string, string> = {};
  for (const [path, page] of Object.entries(manifest)) if (page.url) table[path] = page.url;
  return table;
}

const template = readFileSync(join(root, "scripts/docs-page.html"), "utf8");

for (const path of paths) {
  const source = readFileSync(join(root, path), "utf8");
  const h1 = source.match(/^# (.+)$/m)?.[1] ?? path;
  const body = embedImages(showComments(source.replace(/^# .+\n/m, "")), path);
  const title = manifest[path]?.title ?? h1;

  // JSON inside <script type="application/json"> only needs "</" broken up.
  const data = JSON.stringify({
    path,
    dir: posix.dirname(path),
    repo: REPO_URL,
    links: linkTable(),
    markdown: body,
  }).replace(/<\//g, "<\\/");

  const html = template
    .replaceAll("{{TITLE}}", escapeHtml(title))
    .replaceAll("{{H1}}", escapeHtml(h1))
    .replaceAll("{{KIND}}", escapeHtml(kindOf(path)))
    .replaceAll("{{PATH}}", escapeHtml(path))
    .replaceAll("{{SOURCE_URL}}", escapeHtml(`${REPO_URL}/${path}`))
    .replaceAll("{{UPDATED}}", escapeHtml(lastUpdated(path)))
    .replaceAll("{{MARKED}}", MARKED)
    .replaceAll("{{MERMAID}}", MERMAID)
    .replace("{{DATA}}", () => data);

  const out = join(outDir, path.replace(/\.md$/, ".html"));
  mkdirSync(dirname(out), { recursive: true });
  writeFileSync(out, html);
  console.log(out);
}
