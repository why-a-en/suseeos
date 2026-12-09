"use client";

import { useEffect, useRef, useState, useTransition, type ReactNode } from "react";
import { useRouter, unstable_rethrow } from "next/navigation";
import { toast } from "sonner";
import { Screen, ScrollBody, Foot, Toolbar } from "@/components/ui/screen";
import { TopBar } from "@/components/ui/top-bar";
import { Button } from "@/components/ui/button";
import { Field } from "@/components/ui/field";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { ImageUploadField } from "@/components/image-upload-field";
import { ModifierFieldsList } from "@/components/ui/modifier-fields";
import { SearchField } from "@/components/ui/search-field";
import { OptionChips } from "@/components/ui/option-chips";
import { QtyDial } from "@/components/ui/qty-dial";
import { IconButton } from "@/components/ui/icon-button";
import { EmptyState } from "@/components/ui/empty-state";
import { CustomerRow } from "@/components/ui/customer-row";
import { ProductRow } from "@/components/ui/product-row";
import { Thumb } from "@/components/ui/thumb";
import { ImageViewer } from "@/components/ui/image-viewer";
import { SectionHeader } from "@/components/ui/section-header";
import { Sheet, SheetContent, SheetHeader, SheetBody, SheetFooter } from "@/components/ui/sheet";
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
import { Icon } from "@/components/icon";
import { armNavigationGuard, disarmNavigationGuard } from "@/lib/navigation-guard";
import { cn } from "@/lib/utils";
import { ORDER_SOURCES, ORDER_SOURCE_LABELS, type OrderSource } from "@/lib/order-source";
import { formatPriceRange, priceRange, resolveCombination, selectedOptionIds, type CombinationOverride } from "@/lib/combinations";
import { createProductInlineAction } from "@/app/(dashboard)/products/actions";
import { createCustomerAction, deleteDraftAction, findSameCustomersAction, saveOrderAction, searchCustomersAction } from "./actions";
import { SameCustomerSheet } from "@/components/same-customer-sheet";
import type { SameCustomer } from "@/services/customers";

export interface WizardCustomer {
  id: string;
  name: string;
  phone: string;
  address: string | null;
}

export interface WizardModifierGroup {
  id: string;
  name: string;
  options: { id: string; value: string }[];
}

export interface WizardProduct {
  id: string;
  name: string;
  /** The base price; a Combination may override it (see `combinations`). */
  price: string | null;
  sourceLinks: { url: string; note: string | null }[];
  /** Public URLs in display order; the first is the row thumbnail. */
  images: string[];
  modifierGroups: WizardModifierGroup[];
  /** Combination exceptions keyed by combinationKey — price overrides and
   *  Combinations that aren't sold. Absent key = base price, on sale. */
  combinations: Record<string, CombinationOverride>;
}

/** What the picked Options cost, and whether that Combination is sold. */
function pickPrice(product: WizardProduct, optionIds: string[]) {
  return resolveCombination(product.price, new Map(Object.entries(product.combinations)), optionIds);
}

/** "15,000 MMK" or a range, across the Combinations that are sold. */
function productPriceLabel(product: WizardProduct): string | undefined {
  return formatPriceRange(
    priceRange(
      product.price,
      new Map(Object.entries(product.combinations)),
      product.modifierGroups.map((g) => g.options.map((o) => o.id)),
    ),
  );
}

/** A saved-but-not-placed Order — resuming it reopens the wizard straight
 *  at the Items step with its customer and its still-pending items, all
 *  editable. Saving reconciles them (see saveOrder). */
export interface DraftResume {
  orderId: string;
  customer: WizardCustomer;
  source: OrderSource | null;
  items: { productId: string; productName: string; price: string | null; selection: string[]; modifierOptionIds: string[]; quantity: number }[];
}

interface CartLine {
  key: string;
  productId: string;
  productName: string;
  price: string | null;
  selection: string[];
  modifierOptionIds: string[];
  quantity: number;
}

type Step = "customer" | "items" | "review";

function formatPrice(price: string | null): string | undefined {
  if (!price) return undefined;
  return `${Number(price).toLocaleString()} MMK`;
}

/** The typed query, echoed back in a "no match" line — capped so a long one
 *  doesn't turn the empty state into a wall of text. */
function clipQuery(q: string): string {
  return q.length > 24 ? `${q.slice(0, 24).trimEnd()}…` : q;
}

/** Order-independent fingerprint of the cart — product + option set +
 *  quantity per line. Used to tell whether a resumed draft has actually
 *  been changed. */
function cartSignature(lines: CartLine[]): string {
  return lines
    .map((l) => `${l.productId}:${[...l.modifierOptionIds].sort().join(",")}:${l.quantity}`)
    .sort()
    .join("|");
}

/** One line of the order — the same shape in the panel and on Review. Name
 *  truncates; the extended price (or nothing, when the order carries no
 *  prices) sits at the right of the first row; the options run
 *  comma-separated underneath. Pass `control` (a QtyDial) for the editable
 *  panel — it takes the second row's right side and the quantity shows
 *  there; without it, a plain "×n" sits beside the name. */
function OrderLine({
  name,
  options,
  quantity,
  amount,
  muted = false,
  control,
}: {
  name: string;
  options: string[];
  quantity: number;
  amount: string | null;
  muted?: boolean;
  control?: ReactNode;
}) {
  return (
    <>
      <div className="flex items-baseline justify-between gap-3">
        <span className="flex min-w-0 items-baseline gap-2">
          <span className={cn("min-w-0 truncate font-ui text-body-strong", muted ? "text-text-muted" : "text-text-strong")}>
            {name}
          </span>
          {control == null ? (
            <span className="shrink-0 font-ui text-small text-text-faint [font-variant-numeric:tabular-nums]">×{quantity}</span>
          ) : null}
        </span>
        {amount != null ? (
          <span
            className={cn(
              "shrink-0 font-ui text-small-strong [font-variant-numeric:tabular-nums]",
              muted ? "text-text-faint" : "text-text-strong",
            )}
          >
            {amount}
          </span>
        ) : null}
      </div>
      {options.length || control ? (
        <div className="mt-1 flex items-center justify-between gap-3">
          <span className="min-w-0 truncate font-ui text-small text-text-muted">{options.join(", ")}</span>
          {control ?? null}
        </div>
      ) : null}
    </>
  );
}

/** How many products the picker lists before you type.
 *
 *  Products, unlike customers, arrive complete — the route fetches every
 *  active one, so filtering them in the browser is a correct answer over the
 *  whole catalog rather than over a slice of it. This cap is therefore a
 *  display choice (don't open on a long scroll) and not a limit on what
 *  search can reach. Customers are capped on the server instead, and searched
 *  there — see searchCustomersAction. */
const PRODUCT_BROWSE_CAP = 8;

const STEPS = [
  { key: "customer", label: "Customer" },
  { key: "items", label: "Items" },
  { key: "review", label: "Review" },
] as const;

/** Persistent progress readout across all three steps — the eyebrow text
 *  alone ("Step 2 of 3") is easy to miss above a title that's changed to the
 *  customer's name by then. Making progress this visible is also what makes
 *  "Save as draft" legible as a concept: it's plainly a pause partway
 *  through a multi-step form, not a separate lesser kind of order. Stays put
 *  (doesn't add a fourth step) while configuring one product's modifiers —
 *  that's a sub-state of Items, not its own step.
 *
 *  It's also the primary way to move between steps: any pip whose step is
 *  reachable (see `stepReachable`) is a button that jumps straight there,
 *  carrying all wizard state with it. The current step and any step still
 *  gated behind an unmet prerequisite are inert. */
function StepIndicator({
  step,
  reachable,
  onJump,
}: {
  step: Step;
  reachable: (target: Step) => boolean;
  onJump: (target: Step) => void;
}) {
  const activeIndex = STEPS.findIndex((s) => s.key === step);
  return (
    <Toolbar className="pt-[18px] pb-3">
      <div className="flex items-center">
        {STEPS.map((s, i) => {
          const done = i < activeIndex;
          const active = i === activeIndex;
          const canJump = !active && reachable(s.key);
          const pip = (
            <>
              <span
                className={
                  "flex size-[22px] shrink-0 items-center justify-center rounded-full font-mono text-[11px] " +
                  (done || active ? "border border-transparent bg-accent text-accent-ink" : "border border-line-strong text-text-faint")
                }
              >
                {done ? <Icon name="check" size={12} /> : i + 1}
              </span>
              <span
                className={
                  "ml-1.5 whitespace-nowrap font-ui text-small-strong " +
                  (active ? "text-text-strong" : canJump ? "text-text-body" : "text-text-faint")
                }
              >
                {s.label}
              </span>
            </>
          );
          return (
            <div key={s.key} className="flex items-center" style={{ flex: i < STEPS.length - 1 ? 1 : "0 0 auto" }}>
              {canJump ? (
                <button
                  type="button"
                  onClick={() => onJump(s.key)}
                  aria-label={`Go to ${s.label}`}
                  className="flex items-center rounded-full transition-transform duration-fast ease-standard active:scale-95"
                >
                  {pip}
                </button>
              ) : (
                <span className="flex items-center">{pip}</span>
              )}
              {i < STEPS.length - 1 ? <span className={"mx-2.5 h-px flex-1 " + (done ? "bg-accent" : "bg-line-hairline")} /> : null}
            </div>
          );
        })}
      </div>
    </Toolbar>
  );
}

/** Order creation, as a real multi-step form — Customer, then Items, then
 *  Review — matching docs/PRD.md §7.1: search-or-create the Customer, then
 *  repeatably add products with their modifier selection and quantity,
 *  confirm, save. A dedicated route
 *  (`/orders/new`, this component's only mount point — see its page.tsx)
 *  rather than a Sheet dialog: a 3-step form with its own
 *  product-configuration sub-step is substantial enough to want the full
 *  screen and a real URL, not a modal stacked over the Orders list. Review
 *  is purely a client-side summary — nothing new to fetch or save, it just
 *  holds "Place order" (`saveOrderAction` with `place: true`, which redirects
 *  to the order detail page).
 *
 *  Nothing is written until then. Leaving the wizard with unsaved work —
 *  the top-bar back, the tab bar (guarded via src/lib/navigation-guard), a
 *  refresh — prompts to "Save as draft" first. That's the only way a draft
 *  is created now: an interrupted order, not a deliberate lesser one. A
 *  draft is the order as-is with `placed_at` null; it shows in the Orders
 *  list and reopens here via `/orders/new?draft=<id>` (the `resume` prop),
 *  landing straight on Items. */
export function NewOrderWizard({
  customers,
  customerTotal,
  products,
  resume,
}: {
  /** The browse page shown before anything is typed — not the whole table.
   *  Searching goes to the server (see the effect below). */
  customers: WizardCustomer[];
  customerTotal: number;
  products: WizardProduct[];
  resume?: DraftResume | null;
}) {
  const router = useRouter();
  const [step, setStep] = useState<Step>(resume ? "items" : "customer");
  const [customerQuery, setCustomerQuery] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [addingCustomer, setAddingCustomer] = useState(false);
  const [newCustomerName, setNewCustomerName] = useState("");
  const [newCustomerPhone, setNewCustomerPhone] = useState("");
  const [newCustomerAddress, setNewCustomerAddress] = useState("");
  const [sameCustomers, setSameCustomers] = useState<SameCustomer[]>([]);
  const [customer, setCustomer] = useState<WizardCustomer | null>(resume?.customer ?? null);
  // Where the request came in — picked on Review, required to place.
  const [source, setSource] = useState<OrderSource | null>(resume?.source ?? null);

  const [addingProduct, setAddingProduct] = useState(false);
  const [newProductName, setNewProductName] = useState("");
  const [newProductDescription, setNewProductDescription] = useState("");
  const [newProductPrice, setNewProductPrice] = useState("");
  // Modifier blocks (as many as /products/new allows) live inside
  // ModifierFieldsList's own uncontrolled inputs, read via this form ref at
  // submit — same division of labour that component already has with the
  // full form, rather than mirroring its per-block state up here too.
  const newProductFormRef = useRef<HTMLFormElement>(null);
  // Products created inline during this wizard run. The `products` prop is a
  // server snapshot taken when the route rendered; a product created here
  // has to join the list the Items step is filtering over without a
  // navigation, or the thing you just made isn't there to add.
  const [extraProducts, setExtraProducts] = useState<WizardProduct[]>([]);

  // Resuming a draft hydrates its pending items straight into the cart —
  // there's no separate "already saved" list; everything here is editable.
  const hydrateResumedCart = () =>
    (resume?.items ?? []).map((it, i): CartLine => ({ key: `resumed-${i}`, ...it }));
  const [cart, setCart] = useState<CartLine[]>(hydrateResumedCart);
  const [initialCartSig] = useState(() => cartSignature(hydrateResumedCart()));
  const [picking, setPicking] = useState<WizardProduct | null>(null);
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [qty, setQty] = useState(1);
  // The order so far lives in a panel behind the running-total line in the
  // footer, so the catalog keeps the whole screen no matter how long the
  // order gets.
  const [orderPanelOpen, setOrderPanelOpen] = useState(false);
  // Which of the expanded product's photos is open full-screen; null = none.
  // Always the `picking` product's — only the open picker shows the strip.
  const [viewingImage, setViewingImage] = useState<number | null>(null);
  const [confirmDeleteDraft, setConfirmDeleteDraft] = useState(false);
  // Where a blocked navigation was trying to go — non-null means the
  // "leave without saving?" dialog is open. "" stands for "just close the
  // dialog" cases that shouldn't be reachable.
  const [leaveTo, setLeaveTo] = useState<string | null>(null);

  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  // Customer search runs on the server. It used to filter the `customers`
  // prop, which was the first 200 rows — so the 201st customer could not be
  // found from the one screen whose whole job is finding a customer, and the
  // picker showed no rows rather than admitting it had only looked at part of
  // the table. The obvious next move for anyone hitting that is to create the
  // customer again, which is how you end up with duplicate records.
  //
  // Results are stored with the query they answer, rather than as a bare list
  // plus a separate "searching" flag. That makes staleness a comparison
  // instead of a state to keep in sync: whether a search is outstanding is
  // just "the stored query isn't the current one", which can't drift, and
  // the effect never has to setState on the way in.
  const [customerSearch, setCustomerSearch] = useState<{ query: string; rows: WizardCustomer[] } | null>(null);
  const customerQ = customerQuery.trim();

  useEffect(() => {
    // Empty query needs no request — the browse page below covers it.
    if (!customerQ) return;
    // `cancelled` does two jobs: the timeout is cleared while typing
    // continues (the debounce), and a response that lands after a newer
    // query was issued is dropped — otherwise a slow "yan" arriving after a
    // fast "yang" would show the wrong list under the right query.
    let cancelled = false;
    const timer = setTimeout(async () => {
      try {
        const rows = await searchCustomersAction(customerQ);
        if (!cancelled) setCustomerSearch({ query: customerQ, rows });
      } catch {
        if (!cancelled) setCustomerSearch({ query: customerQ, rows: [] });
      }
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [customerQ]);

  const browsingCustomers = customerQ === "";
  // While a new query is in flight the previous rows stay put rather than
  // blanking — same call the Order log makes, and it keeps the list from
  // flickering empty between keystrokes.
  const visibleMatches = browsingCustomers ? customers : (customerSearch?.rows ?? []);
  const customerSearching = !browsingCustomers && customerSearch?.query !== customerQ;
  // What the browse page is holding back, so the list can say so rather than
  // looking like the whole customer table.
  const hiddenMatchCount = browsingCustomers ? Math.max(0, customerTotal - customers.length) : 0;
  // Same shape as the customer search above: filter client-side over the
  // already-fetched catalog, cap the unfiltered browse view so a large
  // catalog doesn't turn "add a product" into a long scroll before search
  // was even tried.
  // A Server Action re-renders the current route as part of its response, so
  // `products` usually comes back already containing anything created here —
  // but not always (the action can resolve before that payload is applied),
  // and holding it locally is what makes the new product appear instantly.
  // Keeping both means deduping: without this the list rendered the same id
  // twice and React warned about duplicate keys.
  const allProducts = [...extraProducts.filter((e) => !products.some((p) => p.id === e.id)), ...products];
  const matchingProducts = allProducts.filter((p) => p.name.toLowerCase().includes(productQuery.toLowerCase()));
  const visibleProducts = productQuery ? matchingProducts : matchingProducts.slice(0, PRODUCT_BROWSE_CAP);
  const hiddenProductCount = matchingProducts.length - visibleProducts.length;
  const totalItemCount = cart.length;
  // Each line carries its own price — a null one (product has none set)
  // can't be assumed to be 0, so it's tracked separately rather than
  // silently under-totaling.
  let priceTotal = 0;
  let hasUnpricedItem = false;
  for (const line of cart) {
    if (line.price == null) hasUnpricedItem = true;
    else priceTotal += Number(line.price) * line.quantity;
  }
  // New products all carry a price now, but the catalog still holds
  // older ones that don't, and a resumed draft can too. With nothing on
  // the order priced there's no figure worth showing — the docket drops
  // the amount column and just carries line counts.
  const showAmounts = priceTotal > 0;
  const totalText = `${priceTotal.toLocaleString()} MMK${hasUnpricedItem ? "+" : ""}`;

  // Is there work that would be lost by leaving? A fresh order is dirty once
  // a customer is picked or anything is typed; a resumed draft once its
  // items differ from what was saved, or its customer was swapped for a
  // different one via the Items step's "Previous" (see stepReachable).
  // Never while a save is already in flight.
  const dirty =
    !isPending &&
    (resume
      ? cartSignature(cart) !== initialCartSig || customer?.id !== resume.customer.id || source !== resume.source
      : cart.length > 0 || customer !== null);
  // A draft still needs a customer to save against.
  const canSaveDraft = customer !== null;

  /** "Use this one" in the same-person sheet: select the existing Customer
   *  instead of creating a second record for them. */
  function selectExistingCustomer(match: SameCustomer) {
    setSameCustomers([]);
    setCustomer({ id: match.id, name: match.name, phone: match.phone, address: match.address });
    setAddingCustomer(false);
    setStep("items");
  }

  /** Create, or — when `checkFirst` and someone with this name or phone is
   *  already here — stop and ask whether it's the same person. */
  function handleCreateCustomer(checkFirst = true) {
    setError(null);
    startTransition(async () => {
      try {
        if (checkFirst) {
          const found = await findSameCustomersAction({ name: newCustomerName, phone: newCustomerPhone });
          if (found.length > 0) {
            setSameCustomers(found);
            return;
          }
        }
        setSameCustomers([]);
        const created = await createCustomerAction({ name: newCustomerName, phone: newCustomerPhone, address: newCustomerAddress });
        setCustomer({ id: created.id, name: created.name, phone: created.phone, address: newCustomerAddress });
        // The create sub-step's job is done — close it the same way its own
        // "Back" button does, so stepping back to Customer later (Previous,
        // or a progress-indicator jump) lands on the search view with this
        // customer selected, not the create form again.
        setAddingCustomer(false);
        setStep("items");
        toast.success(`${created.name} added.`);
      } catch (e) {
        setSameCustomers([]);
        setError(e instanceof Error ? e.message : "Couldn't create that customer.");
      }
    });
  }

  /** Mirrors handleCreateCustomer: create, drop the row into local state,
   *  and land the agent where they can immediately use it — the new
   *  product's picker opens straight away. If a Modifier was entered the
   *  picker opens on its options (and "Add item" waits for a choice); if
   *  not, quantity is the only remaining decision and "Add item" is live. */
  function handleCreateProduct() {
    if (!newProductFormRef.current) return;
    const formData = new FormData(newProductFormRef.current);
    setError(null);
    startTransition(async () => {
      try {
        const created = await createProductInlineAction(formData);
        if ("error" in created) {
          setError(created.error);
          return;
        }
        const product: WizardProduct = { ...created, combinations: {} };
        setExtraProducts((prev) => [product, ...prev]);
        setAddingProduct(false);
        setNewProductName("");
        setNewProductDescription("");
        setNewProductPrice("");
        // Narrow the list to the new product rather than clearing the
        // query. Cleared, it lands wherever the refreshed catalog sorts it —
        // for anything past the third product that is below the fold, with
        // its picker open somewhere the agent can't see. Filtered, the thing
        // just created is the only row, at the top, already expanded.
        setProductQuery(created.name);
        setPicking(product);
        setSelections({});
        setQty(1);
        toast.success(`${created.name} added.`);
      } catch (e) {
        setError(e instanceof Error ? e.message : "Couldn't create that product.");
      }
    });
  }

  // Expands/collapses inline under the tapped ProductRow (an accordion, not
  // a separate "configure item" screen — that used to fully replace the
  // Items view for one product, which made adding a second item a confusing
  // trip back to something that looked like square one). Tapping the same
  // product again closes it; tapping a different one swaps which is open,
  // since configuring two at once isn't a real use case.
  function togglePicker(product: WizardProduct) {
    setViewingImage(null);
    if (picking?.id === product.id) {
      setPicking(null);
      return;
    }
    setPicking(product);
    setSelections({});
    setQty(1);
  }

  function commitItem() {
    if (!picking) return;
    const product = picking;
    const modifierOptionIds = selectedOptionIds(product.modifierGroups, selections);
    if (!modifierOptionIds) return;
    const { price, isSold } = pickPrice(product, modifierOptionIds);
    if (!isSold) return;
    // Same product, same options = the same line — a second "Add item" bumps
    // its quantity rather than stacking a duplicate row. Options compared as
    // a set so order can't matter.
    const lineKey = (productId: string, ids: string[]) => `${productId}::${[...ids].sort().join(",")}`;
    const thisKey = lineKey(product.id, modifierOptionIds);
    setCart((prev) => {
      const existing = prev.findIndex((line) => lineKey(line.productId, line.modifierOptionIds) === thisKey);
      if (existing !== -1) {
        return prev.map((line, i) => (i === existing ? { ...line, quantity: line.quantity + qty } : line));
      }
      return [
        ...prev,
        {
          key: `${product.id}-${Date.now()}`,
          productId: product.id,
          productName: product.name,
          price,
          selection: product.modifierGroups.map((g) => selections[g.id]).filter(Boolean),
          modifierOptionIds,
          quantity: qty,
        },
      ];
    });
    setPicking(null);
    setSelections({});
    setQty(1);
  }

  function setOrderLineQty(key: string, quantity: number) {
    setCart((prev) => prev.map((line) => (line.key === key ? { ...line, quantity } : line)));
  }

  function removeOrderLine(key: string) {
    const next = cart.filter((line) => line.key !== key);
    setCart(next);
    if (next.length === 0) setOrderPanelOpen(false);
  }

  /** A line's extended price, formatted, or "—" when the product has no set
   *  price. No currency suffix — the docket carries it once, on the total. */
  function lineAmount(productPrice: string | null, quantity: number): string {
    return productPrice == null ? "—" : (Number(productPrice) * quantity).toLocaleString();
  }

  // Every path out of the wizard that isn't "Place order" goes through here:
  // the top-bar back and (via the guard armed below) the tab bar. If
  // there's unsaved work it opens the dialog instead of navigating;
  // otherwise it just goes.
  function leaveWizard(destination: string) {
    if (dirty) setLeaveTo(destination);
    else router.push(destination);
  }

  // While there's unsaved work, arm the shared guard (catches the tab bar's
  // Links), the browser's own unload prompt (catches refresh / close / hard
  // navigation, where only the native dialog is possible), and the
  // browser/OS's own "back" (catches a hardware back button, an edge-swipe
  // gesture, or the browser chrome's own back arrow — none of which go
  // through a `<Link>` we can intercept; they just fire a bare `popstate`
  // straight into Next's router, which was silently discarding the wizard
  // underneath it).
  useEffect(() => {
    if (!dirty) return;
    const onLeave = (destination: string | null) => setLeaveTo(destination ?? "/orders");
    armNavigationGuard(onLeave);
    const onBeforeUnload = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", onBeforeUnload);

    // Standard SPA trick for a `popstate` we can't preventDefault(): push a
    // second history entry at the *same* URL, so the browser's instant,
    // uninterruptible "back" lands on that duplicate instead of actually
    // leaving — same route, wizard stays mounted, nothing visibly changes —
    // then treat the resulting popstate exactly like any other guarded
    // navigation. Re-pushed on every pop rather than consumed once, so an
    // immediate second back-press is caught too. Left un-consumed on
    // cleanup rather than popped back off: `dirty` can also flip false
    // while staying on this same page (cart emptied back out, a resumed
    // draft edited back to its saved state), and calling history.back()
    // there would navigate the agent off a page they never asked to leave.
    // The cost is a harmless duplicate entry some later back-press has to
    // pass through — never lost work, never a surprise navigation.
    history.pushState(null, "", location.href);
    const onPopState = () => {
      history.pushState(null, "", location.href);
      onLeave(null);
    };
    window.addEventListener("popstate", onPopState);

    return () => {
      disarmNavigationGuard(onLeave);
      window.removeEventListener("beforeunload", onBeforeUnload);
      window.removeEventListener("popstate", onPopState);
    };
  }, [dirty]);

  function discardAndLeave() {
    const destination = leaveTo ?? "/orders";
    setLeaveTo(null);
    // router.push doesn't route through the Link guard, so this isn't
    // re-caught; the guard is torn down by the effect cleanup on unmount.
    router.push(destination);
  }

  function saveDraftAndLeave() {
    setLeaveTo(null);
    handleSave(false); // writes the draft, then routes to /orders itself
  }

  function handleDeleteDraft() {
    if (!resume) return;
    setConfirmDeleteDraft(false);
    setError(null);
    startTransition(async () => {
      try {
        await deleteDraftAction(resume.orderId); // redirects to /orders
      } catch (e) {
        // Same as handleSave above — deleteDraftAction's redirect() on
        // success has to be let through, not treated as the failure it
        // otherwise looks like.
        unstable_rethrow(e);
        setError(e instanceof Error ? e.message : "Couldn't delete that draft.");
      }
    });
  }

  // Free movement between steps, driven by the progress indicator. Only the
  // two data-entry sub-steps are torn down; every field of wizard state —
  // the chosen customer, the cart, a half-typed new customer or product — is
  // left exactly as it was, so a jump is never a reset.
  function jumpToStep(target: Step) {
    setAddingCustomer(false);
    setAddingProduct(false);
    setPicking(null);
    setStep(target);
  }

  // Which pips the indicator turns into buttons. A completed step is always
  // revisitable; a step ahead unlocks only once its prerequisite exists —
  // Items needs a customer, Review needs a customer and at least one line.
  // Customer is reachable even on a resumed draft — the step itself already
  // shows whichever customer is currently selected and lets a different one
  // be picked (see the "customer" step's body); saveOrder persists that
  // change on an existing order the same as it always did for a new one.
  function stepReachable(target: Step): boolean {
    if (target === "customer") return true;
    if (target === "items") return customer !== null;
    return customer !== null && totalItemCount > 0;
  }

  function handleSave(place: boolean) {
    if (!customer) return;
    if (place && (totalItemCount === 0 || !source)) return;
    setError(null);
    startTransition(async () => {
      try {
        const result = await saveOrderAction({
          orderId: resume?.orderId,
          customerId: customer.id,
          source,
          items: cart.map((line) => ({ productId: line.productId, modifierOptionIds: line.modifierOptionIds, quantity: line.quantity })),
          place,
        });
        // saveOrderAction redirects when place=true (throws internally, so
        // this line only runs for a draft save) — the revalidated Orders
        // list already reflects it, just head back there.
        void result;
        if (!place) toast.success("Draft saved.");
        router.push("/orders");
      } catch (e) {
        // saveOrderAction's redirect() is what lands here on a successful
        // place — it signals by throwing. Without this, that throw looked
        // like a real failure: the ErrorDialog below flashed open on a
        // cryptic message for the instant before Next's own redirect (which
        // fires independently of this catch) navigated it away underneath.
        unstable_rethrow(e);
        setError(e instanceof Error ? e.message : "Couldn't save the order.");
      }
    });
  }

  let title = "New order";
  let eyebrow = "Customer";
  // The top-bar back leaves the wizard for the Orders list, from every step —
  // stepping backwards is the footer's "Previous" and the progress indicator.
  // The two data-entry sub-steps override this to close themselves instead.
  let onBack: (() => void) | undefined = () => leaveWizard("/orders");
  let body;
  let footer;

  if (step === "customer") {
    body = addingCustomer ? (
      <div className="grid gap-4 px-5">
        <Field label="Name" required>
          <Input icon="user" autoComplete="name" placeholder="Aung Aung" value={newCustomerName} onChange={(e) => setNewCustomerName(e.target.value)} />
        </Field>
        <Field label="Phone" required>
          <Input icon="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="09 987 654 321" value={newCustomerPhone} onChange={(e) => setNewCustomerPhone(e.target.value)} />
        </Field>
        <Field label="Address" required hint="Needed to ship the parcel once it arrives.">
          <Textarea icon="map-pin" rows={2} autoComplete="street-address" placeholder="House, street, township, city" value={newCustomerAddress} onChange={(e) => setNewCustomerAddress(e.target.value)} />
        </Field>
      </div>
    ) : (
      <div className="grid gap-3">
        {/* Same search + create pairing as the Items step below. */}
        <div className="px-5">
          <SearchField
            value={customerQuery}
            onChange={(e) => setCustomerQuery(e.target.value)}
            onClear={() => setCustomerQuery("")}
            placeholder="Name or phone"
            trailing={
              <IconButton
                icon="user-plus"
                label="New customer"
                variant="solid"
                onClick={() => {
                  setAddingCustomer(true);
                  // Seed the name from the search, but never over a name
                  // already typed — you may be coming back to this form.
                  setNewCustomerName((prev) => prev || customerQuery);
                }}
              />
            }
          />
        </div>
        {/* When you've stepped back to this screen the chosen customer is
            still set — surface it, checked, so "my selection is gone" is
            never a question. Pinned only when it isn't already one of the
            rows below (a large table, or a narrowed search). */}
        {customer && !visibleMatches.some((c) => c.id === customer.id) ? (
          <div className="min-w-0">
            <SectionHeader>Selected</SectionHeader>
            <CustomerRow
              name={customer.name}
              phone={customer.phone}
              address={customer.address}
              onClick={() => setStep("items")}
              right={<Icon name="check" size={16} color="var(--color-accent-text)" />}
            />
          </div>
        ) : null}
        <div className={customerSearching ? "opacity-55 transition-opacity duration-fast ease-standard" : "transition-opacity duration-fast ease-standard"}>
          {visibleMatches.map((c) => (
            <CustomerRow
              key={c.id}
              name={c.name}
              phone={c.phone}
              address={c.address}
              onClick={() => {
                setCustomer(c);
                setStep("items");
              }}
              right={c.id === customer?.id ? <Icon name="check" size={16} color="var(--color-accent-text)" /> : undefined}
            />
          ))}
        </div>
        {/* An empty search result is now a real answer — the server looked at
            every customer — so it says so, and points at the + rather than
            leaving the obvious next move as "create a duplicate". Held back
            until the request settles, or every pause mid-word would flash
            "no match" at someone who is still typing. */}
        {!browsingCustomers && !customerSearching && visibleMatches.length === 0 ? (
          <EmptyState
            icon="users"
            title="No match."
            body={`Nobody called “${clipQuery(customerQ)}”. Add them with the + above.`}
          />
        ) : null}
        {hiddenMatchCount > 0 ? (
          <p className="px-5 font-ui text-small text-text-faint">
            Showing {customers.length} of {customerTotal} — search by name or phone to find someone else.
          </p>
        ) : null}
      </div>
    );
    // "+ New customer" used to live here as a full-width pinned button,
    // because it had gone unreachable below a long customer list — but that
    // list is capped at BROWSE_CAP now, and the button has moved to the top
    // of the body beside the search it belongs to. Back in the sub-step is
    // still a real, equally-weighted button, not the small inline text link
    // it once was.
    //
    // The footer carries "Continue to items" only once a customer is
    // chosen — which, thanks to the pick-to-advance shortcut, means you got
    // here by stepping back. It's the forward half of the pair the other
    // steps already have, and its presence is the signal that the earlier
    // choice survived the trip back.
    //
    // In the create sub-step the top-bar back arrow mirrors the footer's
    // Back: it steps back to the customer search, not out of the wizard.
    if (addingCustomer) onBack = () => setAddingCustomer(false);
    footer = addingCustomer ? (
      <div className="flex gap-2">
        <Button variant="secondary" icon="arrow-left" onClick={() => setAddingCustomer(false)}>
          Back
        </Button>
        <Button
          full
          icon="user-plus"
          disabled={!newCustomerName || !newCustomerPhone || !newCustomerAddress || isPending}
          onClick={() => handleCreateCustomer(true)}
          className="flex-1 rounded-full shadow-raised"
        >
          {isPending ? "Creating…" : "Create customer"}
        </Button>
      </div>
    ) : customer ? (
      <Button full iconAfter="chevron-right" onClick={() => setStep("items")} className="rounded-full shadow-raised">
        Continue to items
      </Button>
    ) : null;
  } else if (step === "items") {
    title = customer?.name ?? "Items";
    eyebrow = "Items";
    // Product sub-step closes itself; otherwise the default (leave the
    // wizard) stands.
    if (addingProduct) onBack = () => setAddingProduct(false);
    body = addingProduct ? (
      // Same shape as the Customer step's inline create: the step's body
      // becomes the form and its footer becomes Back / Create, rather than a
      // Sheet stacked over a wizard that already owns the whole screen.
      //
      // A real <form> (not a plain div) so ModifierFieldsList's own
      // uncontrolled inputs can be read back with one `new FormData(...)` at
      // submit, same as /products/new — see handleCreateProduct. Nothing in
      // here posts natively: the "Create product" button lives in the
      // footer, outside this element, and is wired to that ref instead.
      <form ref={newProductFormRef} onSubmit={(e) => e.preventDefault()} className="grid gap-4 px-5">
        <Field label="Name" required>
          <Input
            name="name"
            icon="package"
            autoComplete="off"
            placeholder="Denim jacket"
            value={newProductName}
            onChange={(e) => setNewProductName(e.target.value)}
          />
        </Field>
        <Field label="Description">
          <Textarea
            name="description"
            rows={3}
            placeholder="Colour, fabric, fit — anything the customer should know"
            value={newProductDescription}
            onChange={(e) => setNewProductDescription(e.target.value)}
          />
        </Field>
        <Field label="Price" required>
          <Input
            name="price"
            type="number"
            inputMode="decimal"
            step="0.01"
            min="0"
            icon="coins"
            suffix="MMK"
            placeholder="15000"
            value={newProductPrice}
            onChange={(e) => setNewProductPrice(e.target.value)}
          />
        </Field>
        <Field label="Images">
          <ImageUploadField />
        </Field>

        {/* Same ModifierFieldsList /products/new uses — as many Modifier
            blocks as the agent adds, not just one. Filled in, each is
            created and attached with the product, and the picker that
            opens next lands straight on the first one's options. */}
        <div className="grid gap-2">
          <div className="grid gap-1">
            <span className="font-mono text-label tracking-label uppercase text-text-faint">Modifiers (optional)</span>
            <p className="font-ui text-small text-text-faint">
              Things that vary, and the choices for each — you&rsquo;ll pick one per Modifier for this line next.
            </p>
          </div>
          <ModifierFieldsList />
        </div>
      </form>
    ) : (
      <div className="grid gap-3">
        {/* Just the catalog. What's already on the order lives in a sheet
            behind the pinned bar in the footer, so adding the 12th item
            doesn't mean scrolling past the first 11 — and Notes lives on
            Review. This step is only "find and add products". */}

        {/* Search and "new product" are one row: the moment you find out a
            product isn't in the catalog is the moment you want to add it,
            and that moment happens here, not in a button somewhere else on
            the page. Same pairing the Orders log uses for its date filter. */}
        <div className="px-5">
          <SearchField
            value={productQuery}
            onChange={(e) => setProductQuery(e.target.value)}
            onClear={() => setProductQuery("")}
            placeholder="Search products"
            trailing={
              <IconButton
                icon="plus"
                label="New product"
                variant="solid"
                onClick={() => {
                  setAddingProduct(true);
                  setNewProductName((prev) => prev || productQuery);
                }}
              />
            }
          />
        </div>
        {allProducts.length && visibleProducts.length === 0 ? (
          <EmptyState
            icon="package"
            title="No match."
            body={`Nothing in the catalog called “${clipQuery(productQuery.trim())}”. Add it with the + above.`}
          />
        ) : null}
        {allProducts.length ? (
          visibleProducts.map((p) => {
            const expanded = picking?.id === p.id;
            // `selections` belongs to the open picker only. Modifiers are
            // global, so another row sharing one would otherwise "see" a
            // value it doesn't offer.
            const pickedIds = expanded ? selectedOptionIds(p.modifierGroups, selections) : null;
            const allSelected = pickedIds !== null;
            const picked = pickedIds ? pickPrice(p, pickedIds) : null;
            return (
              <div key={p.id}>
                <ProductRow
                  name={p.name}
                  meta={productPriceLabel(p)}
                  image={p.images[0]}
                  sourceUrl={p.sourceLinks[0]?.url}
                  onClick={() => togglePicker(p)}
                  right={<Icon name={expanded ? "chevron-up" : "chevron-down"} size={16} color="var(--color-text-faint)" />}
                />
                {expanded ? (
                  <div className="grid gap-3 border-b border-line-hairline bg-surface-sunken px-5 py-3">
                    {p.images.length ? (
                      // Every photo, not just the row's thumbnail — tap one to
                      // see it full-screen and confirm it's the right item
                      // before adding it. Scrolls sideways past the fourth.
                      <ul className="-mx-5 flex list-none gap-2 overflow-x-auto px-5 py-0.5 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
                        {p.images.map((src, i) => (
                          <li key={`${src}-${i}`} className="shrink-0">
                            <button
                              type="button"
                              aria-label={`View photo ${i + 1} of ${p.images.length}`}
                              onClick={() => setViewingImage(i)}
                              className="block rounded-sm transition-transform duration-fast ease-standard outline-none active:scale-95 focus-visible:shadow-[var(--focus-ring)]"
                            >
                              <Thumb src={src} size={64} />
                            </button>
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {p.modifierGroups.map((group) => (
                      <Field key={group.id} label={group.name} required group>
                        <OptionChips
                          options={group.options.map((o) => o.value)}
                          value={selections[group.id]}
                          onChange={(v) => setSelections((prev) => ({ ...prev, [group.id]: v as string }))}
                        />
                      </Field>
                    ))}
                    {picked && p.modifierGroups.length > 0 ? (
                      <p className="font-ui text-small text-text-muted">
                        {picked.isSold ? (
                          <>
                            {p.modifierGroups.map((g) => selections[g.id]).join(" / ")} ·{" "}
                            <span className="font-semibold text-text-strong tabular-nums">{formatPrice(picked.price) ?? "No price"}</span>
                          </>
                        ) : (
                          `${p.modifierGroups.map((g) => selections[g.id]).join(" / ")} isn't sold — pick another.`
                        )}
                      </p>
                    ) : null}
                    <Field label="Quantity" group>
                      <QtyDial value={qty} onChange={setQty} min={1} />
                    </Field>
                    <Button
                      full
                      icon="notebook-pen"
                      disabled={!allSelected || picked?.isSold === false}
                      onClick={commitItem}
                      className="rounded-full shadow-raised"
                    >
                      Add item
                    </Button>
                  </div>
                ) : null}
              </div>
            );
          })
        ) : (
          <EmptyState icon="package" title="No products yet." body="Add the first one with the + above." />
        )}
        {hiddenProductCount > 0 ? (
          <p className="px-5 font-ui text-small text-text-faint">
            Showing {PRODUCT_BROWSE_CAP} of {matchingProducts.length} — search by name to find another.
          </p>
        ) : null}
      </div>
    );
    footer = addingProduct ? (
      <div className="flex gap-2">
        <Button variant="secondary" icon="arrow-left" onClick={() => setAddingProduct(false)}>
          Back
        </Button>
        <Button
          full
          icon="plus"
          disabled={!newProductName.trim() || !newProductPrice.trim() || isPending}
          onClick={handleCreateProduct}
          className="flex-1 rounded-full shadow-raised"
        >
          {isPending ? "Creating…" : "Create product"}
        </Button>
      </div>
    ) : (
      <div className="grid gap-3">
        {totalItemCount ? (
          // A plain tappable row — surface, label, summary, chevron — so it
          // reads as "open the order", not as a caption. Opens the panel.
          <button
            type="button"
            onClick={() => setOrderPanelOpen(true)}
            className="flex w-full items-center justify-between gap-3 rounded-md border border-line-hairline bg-surface-raised px-4 py-3 text-left transition-transform duration-fast ease-standard active:scale-[0.985]"
          >
            <span className="flex min-w-0 items-center gap-2.5">
              <Icon name="clipboard-list" size={16} className="shrink-0 text-text-muted" />
              <span className="truncate font-ui text-body-strong text-text-strong">
                {totalItemCount === 1 ? "Order item" : "Order items"}
              </span>
            </span>
            <span className="flex items-center gap-3">
              <span className="font-ui text-small text-text-muted [font-variant-numeric:tabular-nums]">{totalItemCount}</span>
              {showAmounts ? (
                <span className="font-ui text-small-strong text-text-strong [font-variant-numeric:tabular-nums]">
                  {totalText}
                </span>
              ) : null}
              <Icon name="chevron-right" size={16} className="text-text-faint" />
            </span>
          </button>
        ) : null}
        <div className="flex gap-2">
          <Button variant="secondary" icon="arrow-left" onClick={() => jumpToStep("customer")}>
            Previous
          </Button>
          <Button full iconAfter="chevron-right" disabled={!totalItemCount} onClick={() => setStep("review")} className="flex-1 rounded-full shadow-raised">
            Review order
          </Button>
        </div>
      </div>
    );
  } else {
    // Review — purely a client-side summary of what's already in state
    // (existingItems + cart); nothing here has been saved yet.
    title = customer?.name ?? "Review";
    eyebrow = "Review";
    // Top-bar back leaves the wizard (default); "Previous" in the footer is
    // the way back to Items.
    body = (
      <div className="grid gap-3">
        <div className="min-w-0">
          <p className="px-5 font-ui text-small text-text-muted">Check everything, then place the order.</p>
          <SectionHeader>Customer</SectionHeader>
          {customer ? <CustomerRow name={customer.name} phone={customer.phone} address={customer.address} /> : null}
        </div>

        <div className="min-w-0">
          <SectionHeader>Came from</SectionHeader>
          {/* Required to place: the channel is what orders get counted by
              later, and nobody remembers it after the chat is closed. */}
          <OptionChips
            className="px-5"
            options={ORDER_SOURCES.map((s) => ORDER_SOURCE_LABELS[s])}
            value={source ? ORDER_SOURCE_LABELS[source] : null}
            onChange={(label) => setSource(ORDER_SOURCES.find((s) => ORDER_SOURCE_LABELS[s] === label) ?? null)}
          />
          {!source ? <p className="mt-2 px-5 font-ui text-small text-text-muted">Pick one to place the order.</p> : null}
        </div>

        <div className="min-w-0">
          <SectionHeader right={`${totalItemCount} item${totalItemCount === 1 ? "" : "s"}`}>Order</SectionHeader>
          {cart.map((line) => (
            <div key={line.key} className="border-b border-line-hairline px-5 py-3 last:border-b-0">
              <OrderLine
                name={line.productName}
                options={line.selection}
                quantity={line.quantity}
                amount={showAmounts ? lineAmount(line.price, line.quantity) : null}
              />
            </div>
          ))}
          <div className="flex items-baseline justify-between px-5 pt-3">
            <span className="font-mono text-label tracking-label uppercase text-text-faint">Total</span>
            <span
              className={cn(
                "font-ui text-body-strong [font-variant-numeric:tabular-nums]",
                showAmounts ? "text-text-strong" : "text-text-faint",
              )}
            >
              {showAmounts ? totalText : "Not priced yet"}
            </span>
          </div>
        </div>
      </div>
    );
    footer = (
      <div className="flex gap-2">
        <Button variant="secondary" icon="arrow-left" onClick={() => setStep("items")}>
          Previous
        </Button>
        <Button full icon="check" disabled={!totalItemCount || !source || isPending} onClick={() => handleSave(true)} className="flex-1 rounded-full shadow-raised">
          {isPending ? "Saving…" : "Place order"}
        </Button>
      </div>
    );
  }

  return (
    <Screen>
      <TopBar title={title} eyebrow={eyebrow} onBack={onBack} />
      <StepIndicator step={step} reachable={stepReachable} onJump={jumpToStep} />
      <ScrollBody>
        {/* No gutter here — Screen's contract is that the body doesn't get
            one, because full-bleed rows carry their own px-5 and it is part
            of the row rhythm. A gutter here double-padded every list in the
            wizard, so its hairlines stopped 20px short of both screen edges
            and the lists read as boxed-in panels rather than the lists they
            are on every other screen. Non-row content takes `px-5` itself. */}
        <div className="pt-3 pb-12">{body}</div>
      </ScrollBody>
      {footer ? <Foot padded>{footer}</Foot> : null}
      <SameCustomerSheet
        matches={sameCustomers}
        pending={isPending}
        onUse={selectExistingCustomer}
        onConfirm={() => handleCreateCustomer(false)}
        onClose={() => setSameCustomers([])}
      />
      <ErrorDialog open={!!error} message={error} onOk={() => setError(null)} />

      <AlertDialog open={leaveTo !== null} onOpenChange={(open) => !open && setLeaveTo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{resume ? "Leave this draft?" : "Leave without placing the order?"}</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              {resume
                ? "Your changes to this draft aren't saved yet."
                : canSaveDraft
                  ? "Nothing here is saved yet. Save it as a draft to finish later, or leave and lose it."
                  : "Nothing here is saved yet, and there's no customer to save a draft against — leaving now loses it."}
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            {canSaveDraft ? (
              <Button full icon="clock" disabled={isPending} onClick={saveDraftAndLeave}>
                {resume ? "Save changes" : "Save as draft"}
              </Button>
            ) : null}
            <Button full variant="danger" onClick={discardAndLeave}>
              {resume ? "Leave without saving" : "Discard and leave"}
            </Button>
            <AlertDialogCancel>Keep editing</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <AlertDialog open={confirmDeleteDraft} onOpenChange={(open) => !open && setConfirmDeleteDraft(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete this draft?</AlertDialogTitle>
          </AlertDialogHeader>
          <AlertDialogBody>
            <AlertDialogDescription>
              The whole draft and its {totalItemCount} item{totalItemCount === 1 ? "" : "s"} go. This can&rsquo;t be undone.
            </AlertDialogDescription>
          </AlertDialogBody>
          <AlertDialogFooter className="grid gap-2">
            <Button full variant="danger" disabled={isPending} onClick={handleDeleteDraft}>
              Delete draft
            </Button>
            <AlertDialogCancel>Keep it</AlertDialogCancel>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      <ImageViewer
        images={picking?.images ?? []}
        index={viewingImage}
        onIndexChange={setViewingImage}
        title={picking ? `${picking.name} photos` : "Photos"}
      />
      <Sheet open={orderPanelOpen} onOpenChange={setOrderPanelOpen}>
        <SheetContent>
          <SheetHeader title="Order" />
          <SheetBody className="pt-1">
            {customer ? (
              <p className="pb-2 font-ui text-small text-text-muted">{customer.name}</p>
            ) : null}
            {cart.map((line) => (
              <div key={line.key} className="border-b border-line-hairline py-3 last:border-b-0">
                <OrderLine
                  name={line.productName}
                  options={line.selection}
                  quantity={line.quantity}
                  amount={showAmounts ? lineAmount(line.price, line.quantity) : null}
                  control={
                    // Decrementing off 1 removes the line — no separate
                    // delete affordance.
                    <QtyDial
                      value={line.quantity}
                      min={0}
                      onChange={(n) => (n < 1 ? removeOrderLine(line.key) : setOrderLineQty(line.key, n))}
                    />
                  }
                />
              </div>
            ))}

            {resume ? (
              <button
                type="button"
                onClick={() => setConfirmDeleteDraft(true)}
                className="mt-5 flex w-full items-center justify-center gap-2 rounded-sm border border-line-strong bg-danger-wash py-2.5 font-ui text-small-strong text-danger transition-transform duration-fast ease-standard active:scale-[0.985]"
              >
                <Icon name="x" size={15} />
                Delete this draft
              </button>
            ) : null}
          </SheetBody>
          <SheetFooter className="flex items-baseline justify-between">
            <span className="font-mono text-label tracking-label uppercase text-text-faint">Total</span>
            <span
              className={cn(
                "font-ui text-body-strong [font-variant-numeric:tabular-nums]",
                showAmounts ? "text-text-strong" : "text-text-faint",
              )}
            >
              {showAmounts ? totalText : "Not priced yet"}
            </span>
          </SheetFooter>
        </SheetContent>
      </Sheet>
    </Screen>
  );
}
