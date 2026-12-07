"use client";

import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { ImageUploadField } from "@/components/image-upload-field";
import type { PurchaseDetails } from "@/services/purchasing";
import { getInvoiceUploadUrlAction } from "./actions";

const PHOTOS_FIELD = "photoUrls";
const REMOVED_PHOTOS_FIELD = "removedPhotoIds";
const MAX_PHOTOS = 10;

export type SavedPhoto = { id: string; url: string };

/**
 * The checkout's own fields — invoice photos, total, the shop's order
 * number, the day — shared by the record step and a
 * Purchase's edit form so the two can't drift. Uncontrolled where it can
 * be: the surrounding <form> reads them with `readPurchaseDetails`.
 *
 * The total is the one required field; the invoice usually turns up after
 * the fact, often as several screenshots, and can be added later from the
 * Purchase itself (docs/adr/0011-purchase-records.md). There's no
 * platform: it's often impossible to say where something was bought
 * (docs/adr/0013-unsourced-and-buy-sheet.md).
 */
export function PurchaseDetailsFields({
  initial,
  photos = [],
  today,
  onUploadingChange,
}: {
  initial?: Partial<Omit<PurchaseDetails, "photoUrls">>;
  /** Already-saved invoice photos, on an edit. */
  photos?: SavedPhoto[];
  /** Today in the viewer's timezone (YYYY-MM-DD), the default day. */
  today: string;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  return (
    <div className="grid gap-4">
      <Field label="Total paid" required>
        <Input
          name="totalAmount"
          inputMode="decimal"
          icon="coins"
          suffix="MMK"
          placeholder="84,500"
          autoComplete="off"
          defaultValue={initial?.totalAmount ? Number(initial.totalAmount).toLocaleString("en-US") : undefined}
        />
      </Field>
      <Field label="Invoice photos" hint="Can be added later.">
        <ImageUploadField
          name={PHOTOS_FIELD}
          removedFieldName={REMOVED_PHOTOS_FIELD}
          initialImages={photos}
          getUploadUrl={getInvoiceUploadUrlAction}
          max={MAX_PHOTOS}
          onBusyChange={onUploadingChange}
        />
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label="Order no.">
          <Input name="platformOrderRef" placeholder="Optional" autoComplete="off" defaultValue={initial?.platformOrderRef ?? undefined} />
        </Field>
        <Field label="Date" required>
          <Input name="purchasedOn" type="date" max={today} defaultValue={initial?.purchasedOn ?? today} />
        </Field>
      </div>
    </div>
  );
}

/** Reads PurchaseDetailsFields back out of its form. The photos are the
 *  whole set to keep, in order: the saved ones not removed, then anything
 *  just uploaded. */
export function readPurchaseDetails(form: FormData, saved: SavedPhoto[] = []): PurchaseDetails {
  const removed = new Set(form.getAll(REMOVED_PHOTOS_FIELD).map(String));
  const uploaded = form.getAll(PHOTOS_FIELD).map(String).filter(Boolean);
  return {
    totalAmount: String(form.get("totalAmount") ?? ""),
    platformOrderRef: String(form.get("platformOrderRef") ?? ""),
    purchasedOn: String(form.get("purchasedOn") ?? ""),
    photoUrls: [...saved.filter((p) => !removed.has(p.id)).map((p) => p.url), ...uploaded],
  };
}
