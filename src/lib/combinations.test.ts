import { describe, expect, it } from "vitest";
import { cartesian, combinationKey, formatPriceRange, priceRange, resolveCombination, selectedOptionIds } from "./combinations";

describe("combinationKey", () => {
  it("doesn't depend on the order Options were picked in", () => {
    expect(combinationKey(["b", "a", "c"])).toBe(combinationKey(["c", "b", "a"]));
  });
});

describe("cartesian", () => {
  it("varies the first list slowest", () => {
    expect(cartesian([["Black", "White"], ["M", "L"]])).toEqual([
      ["Black", "M"],
      ["Black", "L"],
      ["White", "M"],
      ["White", "L"],
    ]);
  });

  it("gives one empty Combination for a Simple product", () => {
    expect(cartesian([])).toEqual([[]]);
  });
});

describe("resolveCombination / priceRange", () => {
  const overrides = new Map([
    [combinationKey(["black", "xl"]), { price: "17000.00", isSold: true }],
    [combinationKey(["white", "l"]), { price: null, isSold: false }],
  ]);
  const lists = [
    ["black", "white"],
    ["m", "l", "xl"],
  ];

  it("falls back to the base price when a Combination has no row", () => {
    expect(resolveCombination("15000.00", overrides, ["white", "m"])).toEqual({ price: "15000.00", isSold: true });
  });

  it("uses a Combination's own price, regardless of pick order", () => {
    expect(resolveCombination("15000.00", overrides, ["xl", "black"]).price).toBe("17000.00");
  });

  it("reports a switched-off Combination as not sold", () => {
    expect(resolveCombination("15000.00", overrides, ["white", "l"]).isSold).toBe(false);
  });

  it("ranges over sold Combinations only", () => {
    expect(priceRange("15000.00", overrides, lists)).toEqual({ min: 15000, max: 17000 });
    expect(formatPriceRange(priceRange("15000.00", overrides, lists))).toBe(`${(15000).toLocaleString()}–${(17000).toLocaleString()} MMK`);
  });

  it("is one price for a Simple product, and nothing without a price", () => {
    expect(formatPriceRange(priceRange("9000.00", undefined, []))).toBe(`${(9000).toLocaleString()} MMK`);
    expect(priceRange(null, undefined, [])).toBeNull();
  });
});

describe("selectedOptionIds", () => {
  const colour = { id: "colour", options: [{ id: "red", value: "Red" }, { id: "black", value: "Black" }] };
  const size = { id: "size", options: [{ id: "m", value: "M" }] };

  it("resolves one Option id per Modifier, in the Product's order", () => {
    expect(selectedOptionIds([colour, size], { size: "M", colour: "Black" })).toEqual(["black", "m"]);
  });

  it("is null until every Modifier has a choice", () => {
    expect(selectedOptionIds([colour, size], { colour: "Red" })).toBeNull();
  });

  it("is null, not a throw, for a value this Product doesn't offer", () => {
    // Picked on another Product that shares the global Colour Modifier.
    expect(selectedOptionIds([colour], { colour: "White" })).toBeNull();
  });

  it("is an empty list for a Simple product", () => {
    expect(selectedOptionIds([], {})).toEqual([]);
  });
});
