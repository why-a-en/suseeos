import { describe, expect, it } from "vitest";
import { byCombination, inCart, parseCart, setBought, unitsInCart } from "./purchase-cart";

const A = { orderItemId: "a", selection: "Black", qty: 2 };
const B = { orderItemId: "b", selection: "White", qty: 1 };
const C = { orderItemId: "c", selection: "Black", qty: 3 };

describe("byCombination", () => {
  it("adds up each combination across customers, oldest line first", () => {
    expect(byCombination([A, B, C])).toEqual([
      { label: "Black", needed: 5, lines: [A, C] },
      { label: "White", needed: 1, lines: [B] },
    ]);
  });
});

describe("setBought", () => {
  it("fills the oldest order first and leaves the rest out of the cart", () => {
    expect(setBought({}, [A, C], 3)).toEqual({ a: 2, c: 1 });
    expect(setBought({}, [A, C], 1)).toEqual({ a: 1 });
  });

  it("replaces what was there, and zero takes it out without touching others", () => {
    expect(setBought({ a: 2, c: 3, b: 1 }, [A, C], 0)).toEqual({ b: 1 });
  });

  it("never takes more than was ordered", () => {
    expect(setBought({}, [A, C], 99)).toEqual({ a: 2, c: 3 });
  });
});

describe("reading the cart against live lines", () => {
  it("clamps to what's still wanted and ignores lines that are gone", () => {
    expect(inCart({ a: 5 }, A)).toBe(2);
    expect(unitsInCart({ a: 1, gone: 4 }, [A, C])).toBe(1);
  });
});

describe("parseCart", () => {
  it("survives anything the device hands back", () => {
    for (const bad of [null, "", "{", "[1]", "3", "null"]) expect(parseCart(bad)).toEqual({});
    expect(parseCart('{"a":2,"b":0,"c":-1,"d":1.5,"e":"2"}')).toEqual({ a: 2 });
  });
});
