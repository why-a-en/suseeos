import { describe, expect, it } from "vitest";
import { DIAL_TICKS, dialTicksLit } from "./dial";

describe("dialTicksLit", () => {
  it("is full only when everything is done", () => {
    expect(dialTicksLit(999, 1000)).toBe(DIAL_TICKS - 1);
    expect(dialTicksLit(1000, 1000)).toBe(DIAL_TICKS);
    expect(dialTicksLit(13, 11)).toBe(DIAL_TICKS);
  });

  it("is empty only when nothing is done, or there's nothing to do", () => {
    expect(dialTicksLit(1, 1000)).toBe(1);
    expect(dialTicksLit(0, 10)).toBe(0);
    expect(dialTicksLit(0, 0)).toBe(0);
  });

  it("is proportional in between", () => {
    expect(dialTicksLit(21, 24)).toBe(63);
  });
});
