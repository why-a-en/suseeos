"use client";

import { useState } from "react";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ImageUploadField } from "@/components/image-upload-field";
import type { PurchaseDetails, PurchasePlatform } from "@/services/purchasing";
import { PLATFORM_OPTIONS } from "./format";
import { getInvoiceUploadUrlAction } from "./actions";

const INVOICE_FIELD = "invoiceUrl";
const REMOVED_INVOICE_FIELD = "removedInvoice";

/**
 * The checkout's own fields — invoice photo, total, platform, the
 * platform's order number, the day — shared by the record step and a
 * Purchase's edit form so the two can't drift. Uncontrolled where it can
 * be: the surrounding <form> reads them with `readPurchaseDetails`.
 *
 * The total is the one required field; the invoice usually turns up after
 * the fact and can be attached later from the Purchase itself
 * (docs/adr/0011-purchase-records.md).
 */
export function PurchaseDetailsFields({
  initial,
  today,
  onUploadingChange,
}: {
  initial?: Partial<PurchaseDetails>;
  /** Today in the viewer's timezone (YYYY-MM-DD), the default day. */
  today: string;
  onUploadingChange?: (uploading: boolean) => void;
}) {
  const [platform, setPlatform] = useState<PurchasePlatform>(initial?.platform ?? "lazada");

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
      <Field label="Invoice photo" hint="Can be added later.">
        <ImageUploadField
          name={INVOICE_FIELD}
          removedFieldName={REMOVED_INVOICE_FIELD}
          initialImages={initial?.invoiceUrl ? [{ id: "invoice", url: initial.invoiceUrl }] : []}
          getUploadUrl={getInvoiceUploadUrlAction}
          max={1}
          addLabel="Add invoice"
          onBusyChange={onUploadingChange}
        />
      </Field>
      <Field label="Bought on" group>
        <SegmentedControl options={PLATFORM_OPTIONS} value={platform} onChange={setPlatform} />
        <input type="hidden" name="platform" value={platform} />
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

/** Reads PurchaseDetailsFields back out of its form. `existingInvoice` is
 *  the saved photo on an edit, kept unless it was removed or replaced. */
export function readPurchaseDetails(form: FormData, existingInvoice: string | null = null): PurchaseDetails {
  const uploaded = form.get(INVOICE_FIELD);
  const removed = form.getAll(REMOVED_INVOICE_FIELD).length > 0;
  return {
    totalAmount: String(form.get("totalAmount") ?? ""),
    platform: String(form.get("platform") ?? "") as PurchasePlatform,
    platformOrderRef: String(form.get("platformOrderRef") ?? ""),
    purchasedOn: String(form.get("purchasedOn") ?? ""),
    invoiceUrl: typeof uploaded === "string" && uploaded ? uploaded : removed ? null : existingInvoice,
  };
}
