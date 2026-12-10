---
status: accepted
supersedes: ADR-0013's "Add to purchase, next"; ADR-0009's confirm step and shortfall choice
---

# Mark what was bought, then record it once

The Supplier finds a product, buys what they can get, and needs to note the
number right then. The buy sheet could only add a whole product; how many
were actually bought was asked much later, on the record step, for every
product at once and customer by customer. The basket was also React state,
so it was gone if the phone closed the app while the Supplier was in
Lazada, which is exactly where they go between products.

## Decision

**The buy sheet asks how many were bought, per Combination.** One counter
each for Black / M and White / L, because that is how it's picked in the
shop. They start at everything needed. **Mark N bought** closes the sheet.

**It gathers into one draft purchase.** `/purchase-queue/record` lists what
was bought, then takes the total, invoice photos, order number and day, and
saves one Purchase (ADR-0011, unchanged).

**Coming up short needs no decision.** The oldest orders are filled first
and the rest stays To buy. Giving up on it is a separate act: **Can't
source**, where the Supplier ticks which customers' lines go to Support. It
offers only what isn't marked bought, and splits a part-bought line, so it
works before or after the purchase is recorded.

**The draft is kept on the device** (`localStorage`, one per person per
Store), as Order Item id → units. It is read against the live queue every
time, so a line that has shrunk or gone can't be recorded; the screen says
how many units that affected, since they may already be paid for.

## Considered and rejected

- **Calling it a cart.** It behaves like one, but a cart holds things not yet
  bought and these already are; the glossary also keeps "cart" away from
  Orders. The screens just say "bought".
- **A drafts table.** Follows the person between devices and could show two
  Suppliers each other's drafts. Neither has been needed, and it would be a
  migration and a write per tap for something that lives an hour or two.
- **One Purchase per shop.** Totals would match each shop's invoice, at the
  cost of picking a shop per product, which ADR-0013 stopped asking because
  Suppliers often don't know.
- **A counter per customer.** Lets the Supplier choose who gets short stock,
  but it's slower in the common case, and oldest first is what they'd pick.
