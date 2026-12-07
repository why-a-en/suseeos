"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { linkHost, shortUrl, type SourceLinkDraft } from "./model";

/**
 * Where the Supplier can buy this — any number of links, including two on
 * the same shop. Each row names the shop (worked out from the link) and
 * carries an optional note, which is what tells two Lazada sellers apart.
 *
 * The "Paste another link" box commits on Add or Enter; whatever is still
 * sitting in it when the product is saved is kept too (the parent reads
 * `draft`), so a link pasted and not yet added isn't silently dropped.
 */
export function SourceLinksField({
  links,
  onChange,
  draft,
  onDraftChange,
}: {
  links: SourceLinkDraft[];
  onChange: (links: SourceLinkDraft[]) => void;
  draft: string;
  onDraftChange: (draft: string) => void;
}) {
  const [editingNote, setEditingNote] = useState<string | null>(null);

  function add() {
    const url = draft.trim();
    if (!url) return;
    onChange([...links, { key: crypto.randomUUID(), url, note: "" }]);
    onDraftChange("");
  }

  function update(key: string, patch: Partial<SourceLinkDraft>) {
    onChange(links.map((l) => (l.key === key ? { ...l, ...patch } : l)));
  }

  return (
    <div className="grid gap-1.5">
      <span className="font-mono text-label tracking-label uppercase text-text-muted">Source links</span>

      {links.length > 0 ? (
        <ul className="grid rounded-sm border border-line-hairline bg-surface-card">
          {links.map((link, i) => {
            const shop = linkHost(link.url);
            return (
              <li key={link.key} className={i > 0 ? "border-t border-line-hairline" : undefined}>
                <div className="flex min-h-13 items-center gap-2 py-1 pr-1 pl-3">
                  <div className="flex min-w-0 flex-1 flex-col">
                    <span className="flex items-baseline gap-1.5 font-ui text-body-strong text-text-strong">
                      {shop}
                      {link.note && editingNote !== link.key ? (
                        <button
                          type="button"
                          onClick={() => setEditingNote(link.key)}
                          className="min-w-0 cursor-pointer truncate font-normal text-text-body transition-opacity duration-fast ease-standard active:opacity-60"
                        >
                          · {link.note}
                        </button>
                      ) : null}
                      {!link.note && editingNote !== link.key ? (
                        <button
                          type="button"
                          onClick={() => setEditingNote(link.key)}
                          className="cursor-pointer font-ui text-small-strong text-text-muted underline underline-offset-3 transition-opacity duration-fast ease-standard active:opacity-60"
                        >
                          Add a note
                        </button>
                      ) : null}
                    </span>
                    <a
                      href={link.url}
                      target="_blank"
                      rel="noreferrer"
                      className="truncate font-ui text-small text-text-faint no-underline hover:text-text-muted"
                    >
                      {shortUrl(link.url)}
                    </a>
                  </div>
                  <IconButton icon="x" label={`Remove ${shop} link`} size="icon" onClick={() => onChange(links.filter((l) => l.key !== link.key))} />
                </div>
                {editingNote === link.key ? (
                  <div className="px-3 pb-3">
                    <Input
                      autoFocus
                      aria-label={`Note for the ${shop} link`}
                      placeholder="Seller or store name"
                      defaultValue={link.note}
                      onBlur={(e) => {
                        update(link.key, { note: e.target.value.trim() });
                        setEditingNote(null);
                      }}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          e.currentTarget.blur();
                        }
                      }}
                    />
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      ) : null}

      <div className="flex gap-2">
        <Input
          className="min-w-0 flex-1"
          type="url"
          inputMode="url"
          icon="link"
          aria-label="Add a source link"
          placeholder={links.length ? "Paste another link" : "Paste the Lazada or TikTok Shop link"}
          value={draft}
          onChange={(e) => onDraftChange(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              add();
            }
          }}
        />
        {draft.trim() ? (
          <Button type="button" variant="secondary" onClick={add}>
            Add
          </Button>
        ) : null}
      </div>
      <p className="font-ui text-small text-text-faint">
        Optional. Add every listing the Supplier could buy from, even two on the same shop — a note like the seller
        name tells them apart.
      </p>
    </div>
  );
}
