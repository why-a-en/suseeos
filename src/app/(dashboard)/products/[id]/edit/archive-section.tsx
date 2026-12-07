"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setProductStatusAction } from "../../actions";

/**
 * The bottom of the edit screen: take the product off sale, or put it back.
 *
 * It lives here rather than in a TopBar corner because it changes what the
 * team can sell — next to the Back arrow it was one mis-tap away. It acts
 * at once (it's undoable from this same button) and is separate from Save,
 * so it neither needs nor discards the form's unsaved edits.
 */
export function ArchiveSection({ productId, name, archived }: { productId: string; name: string; archived: boolean }) {
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      try {
        await setProductStatusAction(productId, archived ? "active" : "archived");
        toast.success(archived ? `${name} is back on sale.` : `${name} archived.`);
      } catch {
        toast.error("Couldn't update that product.");
      }
    });
  }

  return (
    <section className="grid gap-2 border-t border-line-hairline px-5 pt-5 pb-10">
      <span className="font-mono text-label tracking-label uppercase text-text-muted">{archived ? "Archived" : "Archive"}</span>
      <p className="font-ui text-small text-text-faint">
        {archived
          ? "Hidden from new orders. Unarchive to sell it again."
          : "Hide it from new orders. Orders that already have it are unchanged, and you can unarchive it any time."}
      </p>
      <Button full type="button" variant="secondary" icon={archived ? "rotate-ccw" : "eye-off"} disabled={pending} onClick={toggle}>
        {pending ? "Saving…" : archived ? "Unarchive product" : "Archive product"}
      </Button>
    </section>
  );
}
