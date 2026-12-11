/** Items in one row per customer, so Support makes one call about everything
 *  that customer can't get. Keeps the order given: customers appear where
 *  their first item does, so an oldest-first list stays oldest first. */
export function groupByCustomer<T extends { customerId: string }>(items: T[]): { customerId: string; items: T[] }[] {
  const groups = new Map<string, T[]>();
  for (const item of items) {
    const group = groups.get(item.customerId);
    if (group) group.push(item);
    else groups.set(item.customerId, [item]);
  }
  return [...groups].map(([customerId, grouped]) => ({ customerId, items: grouped }));
}
