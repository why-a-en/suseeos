"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { Button } from "@/components/ui/button";
import { ErrorDialog } from "@/components/ui/error-dialog";
import {
  AlertDialog,
  AlertDialogContent,
  AlertDialogHeader,
  AlertDialogBody,
  AlertDialogFooter,
  AlertDialogTitle,
  AlertDialogDescription,
  AlertDialogCancel,
} from "@/components/ui/alert-dialog";
import { EDIT_WORDING, SameCustomerSheet } from "@/components/same-customer-sheet";
import { findSameCustomersAction } from "@/app/(dashboard)/orders/actions";
import type { SameCustomer } from "@/services/customers";
import { deleteCustomerAction, updateCustomerAction } from "../actions";

interface CustomerDetail {
  id: string;
  name: string;
  phone: string;
  address: string | null;
}

/** Edit a Customer, or delete one nobody has ordered for. Same three fields
 *  as /customers/new, prefilled; Delete sits in the top bar behind a
 *  confirmation. A Customer with Orders can't be deleted — the server says
 *  so, and that message lands in the ErrorDialog. */
export function CustomerDetailView({ customer }: { customer: CustomerDetail }) {
  const router = useRouter();
  const [name, setName] = useState(customer.name);
  const [phone, setPhone] = useState(customer.phone);
  const [address, setAddress] = useState(customer.address ?? "");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [matches, setMatches] = useState<SameCustomer[]>([]);

  const dirty = name !== customer.name || phone !== customer.phone || address !== (customer.address ?? "");
  // Only a new name or phone can make this Customer look like someone else;
  // an address fix shouldn't ask.
  const identityChanged = name.trim() !== customer.name.trim() || phone.trim() !== customer.phone.trim();

  /** Save, or — when `checkFirst` and the new name or phone matches another
   *  Customer — stop and ask whether it's the same person. */
  function handleSave(checkFirst: boolean) {
    setError(null);
    startTransition(async () => {
      try {
        if (checkFirst && identityChanged) {
          const found = await findSameCustomersAction({ name, phone, excludeId: customer.id });
          if (found.length > 0) {
            setMatches(found);
            return;
          }
        }
        const result = await updateCustomerAction({ customerId: customer.id, name, phone, address });
        setMatches([]);
        if (result.error) setError(result.error);
        else toast.success("Customer updated.");
      } catch (e) {
        setMatches([]);
        setError(e instanceof Error ? e.message : "Couldn't save this customer.");
      }
    });
  }

  /** "Open this one": nothing is saved; go look at the other Customer. */
  function handleOpen(match: SameCustomer) {
    setMatches([]);
    router.push(`/customers/${match.id}`);
  }

  function handleDelete() {
    setError(null);
    startTransition(async () => {
      // Success redirects to the list (which toasts); only a refusal returns.
      const result = await deleteCustomerAction(customer.id);
      setConfirmDelete(false);
      if (result?.error) setError(result.error);
    });
  }

  return (
    <Screen>
      <TopBar
        title={customer.name}
        backHref="/customers"
        right={
          <Button type="button" variant="ghost" size="sm" disabled={isPending} onClick={() => setConfirmDelete(true)}>
            Delete
          </Button>
        }
      />
      <ScrollBody>
        <div className="grid gap-4 px-5 pt-4 pb-8">
          <Field label="Name" required>
            <Input icon="user" autoComplete="name" value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
          <Field label="Phone" required>
            <Input
              icon="phone"
              type="tel"
              inputMode="tel"
              autoComplete="tel"
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
            />
          </Field>
          <Field label="Address" required hint="Needed to ship the parcel once it arrives.">
            <Textarea
              icon="map-pin"
              rows={2}
              autoComplete="street-address"
              placeholder="House, street, township, city"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
            />
          </Field>
          <Button full icon="check" disabled={!dirty || !name || !phone || !address || isPending} onClick={() => handleSave(true)}>
            {isPending && dirty ? "Saving…" : "Save changes"}
          </Button>
        </div>
      </ScrollBody>

      <AlertDialog open={confirmDelete} onOpenChange={(open) => !open && setConfirmDelete(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {customer.name}?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>This can&rsquo;t be undone.</AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            <Button full variant="danger" disabled={isPending} onClick={handleDelete}>
              {isPending ? "Deleting…" : "Delete customer"}
            </Button>
            <AlertDialogCancel>Keep them</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <SameCustomerSheet
        matches={matches}
        pending={isPending}
        wording={EDIT_WORDING}
        onUse={handleOpen}
        onConfirm={() => handleSave(false)}
        onClose={() => setMatches([])}
      />
      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />
    </Screen>
  );
}
