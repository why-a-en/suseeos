import { describe, expect, it } from "vitest";
import { clampPage, pageItems } from "./pagination";

describe("clampPage", () => {
  it("keeps a page inside the range", () => {
    expect(clampPage(2, 50, 20)).toBe(2);
    expect(clampPage(9, 50, 20)).toBe(3);
    expect(clampPage(0, 50, 20)).toBe(1);
  });

  it("is page 1 for an empty list", () => {
    expect(clampPage(4, 0, 20)).toBe(1);
  });
});

describe("pageItems", () => {
  it("lists every page when there are few", () => {
    expect(pageItems(1, 3)).toEqual([1, 2, 3]);
  });

  it("collapses long runs", () => {
    expect(pageItems(5, 10)).toEqual([1, "gap", 4, 5, 6, "gap", 10]);
  });

  it("shows a single skipped page rather than a gap", () => {
    expect(pageItems(4, 7)).toEqual([1, 2, 3, 4, 5, 6, 7]);
  });
});
