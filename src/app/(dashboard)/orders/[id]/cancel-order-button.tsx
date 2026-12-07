"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { ErrorDialog } from "@/components/ui/error-dialog";
import { cancelOrderAction } from "../actions";

/**
 * "Cancel order": one tap cancels every item on this Order still in
 * progress; Sent items are left alone (services/order-status.ts). Permanent,
 * so the first tap only arms it — a second within 3s fires, same as
 * Parcels' "Cancel the rest". Stays on the page afterwards: the Order's
 * status and item badges are what confirm it worked.
 */
export function CancelOrderButton({ orderId, openCount }: { orderId: string; openCount: number }) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [armed, setArmed] = useState(false);

  useEffect(() => {
    if (!armed) return;
    const timer = setTimeout(() => setArmed(false), 3000);
    return () => clearTimeout(timer);
  }, [armed]);

  function onClick() {
    if (!armed) {
      setArmed(true);
      return;
    }
    setArmed(false);
    startTransition(async () => {
      try {
        const res = await cancelOrderAction(orderId);
        if ("error" in res) {
          setError(res.error);
          return;
        }
        toast.success(`Order cancelled: ${res.count} ${res.count === 1 ? "item" : "items"}`);
        router.refresh();
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't cancel this order.");
      }
    });
  }

  return (
    <>
      <Button full variant="danger" icon={armed ? "triangle-alert" : "x"} disabled={pending} onClick={onClick}>
        {pending ? "Cancelling…" : armed ? "Tap again to confirm" : `Cancel order (${openCount} ${openCount === 1 ? "item" : "items"})`}
      </Button>
      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </>
  );
}
