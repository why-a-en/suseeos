"use client";

import { useTransition } from "react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { setProductStatusAction } from "../actions";

export function ArchiveButton({ productId, name, status }: { productId: string; name: string; status: "active" | "archived" }) {
  const [pending, startTransition] = useTransition();

  function toggle() {
    startTransition(async () => {
      try {
        await setProductStatusAction(productId, status === "active" ? "archived" : "active");
        toast.success(status === "active" ? `${name} archived.` : `${name} unarchived.`);
      } catch {
        toast.error("Couldn't update that product.");
      }
    });
  }

  return (
    <Button type="button" variant="ghost" size="sm" disabled={pending} onClick={toggle}>
      {status === "active" ? "Archive" : "Unarchive"}
    </Button>
  );
}
