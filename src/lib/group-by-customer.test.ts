import { describe, expect, it } from "vitest";
import { groupByCustomer } from "./group-by-customer";

describe("groupByCustomer", () => {
  it("puts a customer's items together, in the order they first appear", () => {
    const items = [
      { id: 1, customerId: "thiri" },
      { id: 2, customerId: "komin" },
      { id: 3, customerId: "thiri" },
    ];
    expect(groupByCustomer(items)).toEqual([
      { customerId: "thiri", items: [items[0], items[2]] },
      { customerId: "komin", items: [items[1]] },
    ]);
  });

  it("keeps two customers with the same name apart", () => {
    const items = [
      { customerId: "a", customerName: "Su Su" },
      { customerId: "b", customerName: "Su Su" },
    ];
    expect(groupByCustomer(items)).toHaveLength(2);
  });

  it("is empty for no items", () => {
    expect(groupByCustomer([])).toEqual([]);
  });
});
