"use client";

import { useState } from "react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { IconButton } from "@/components/ui/icon-button";
import { Icon } from "@/components/icon";
import { linkHost, shortUrl, type SourceLinkDraft } from "./model";

/**
 * Where the Supplier can buy this — any number of links, including two on
 * the same shop. Each row names the shop (worked out from the link) and
 * carries an optional note, which is what tells two Lazada sellers apart.
 *
 * Each row has exactly two targets: the row body (edit the note) and ×
 * (remove). The URL is plain text, not a link — it used to be a live
 * `<a target=_blank>` sitting right under a small "Add a note" text button,
 * so a slightly-off tap left the app for the shop instead of opening the
 * note. Opening a listing is the product page's job, not the form's.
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
                <div className="flex min-h-14 items-stretch gap-1 pr-1">
                  <button
                    type="button"
                    aria-label={link.note ? `Edit note for the ${shop} link` : `Add a note to the ${shop} link`}
                    aria-expanded={editingNote === link.key}
                    onClick={() => setEditingNote(link.key)}
                    className="flex min-w-0 flex-1 cursor-pointer items-center gap-3 rounded-l-sm py-2 pl-3 text-left outline-none transition-colors duration-fast ease-standard hover:bg-surface-hover active:bg-surface-hover focus-visible:shadow-[var(--focus-ring)]"
                  >
                    <span className="flex min-w-0 flex-1 flex-col">
                      <span className="truncate font-ui text-body-strong text-text-strong">
                        {shop}
                        {link.note ? <span className="font-normal text-text-body"> · {link.note}</span> : null}
                      </span>
                      <span className="truncate font-ui text-small text-text-faint">{shortUrl(link.url)}</span>
                    </span>
                    {editingNote !== link.key ? (
                      <span className="inline-flex shrink-0 items-center gap-1 font-ui text-small-strong text-text-muted">
                        <Icon name="pencil" size={13} />
                        {link.note ? "Edit" : "Add note"}
                      </span>
                    ) : null}
                  </button>
                  <IconButton icon="x" label={`Remove ${shop} link`} size="icon" className="self-center" onClick={() => onChange(links.filter((l) => l.key !== link.key))} />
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
