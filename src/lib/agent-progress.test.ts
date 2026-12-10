import { describe, expect, it } from "vitest";
import { agentEncouragement, agentProgress } from "./agent-progress";
import { todayInRoleTimezone } from "./timezone";

const dayOf = (date: Date) => todayInRoleTimezone("support_agent", date);
const now = new Date("2026-12-10T12:00:00Z");
const daysAgo = (n: number, count = 1) => Array.from({ length: count }, () => new Date(now.getTime() - n * 86_400_000));

describe("agentProgress", () => {
  it("splits today, this week and last week", () => {
    const p = agentProgress([...daysAgo(0, 2), ...daysAgo(6), ...daysAgo(7, 3), ...daysAgo(13), ...daysAgo(14)], dayOf, now);
    expect(p).toMatchObject({ today: 2, week: 3, lastWeek: 4 });
  });

  it("takes the best day from the 29 days before today", () => {
    expect(agentProgress([...daysAgo(0, 9), ...daysAgo(29, 5), ...daysAgo(30, 8)], dayOf, now).bestBefore).toBe(5);
  });

  it("uses Myanmar's midnight, not the server's", () => {
    // 17:29Z and 17:30Z on the 9th are either side of midnight in Yangon.
    const p = agentProgress([new Date("2026-12-09T17:29:00Z"), new Date("2026-12-09T17:30:00Z")], dayOf, now);
    expect(p).toMatchObject({ today: 1, bestBefore: 1 });
  });
});

describe("agentEncouragement", () => {
  const say = (today: number, bestBefore: number) => agentEncouragement({ today, bestBefore, week: 0, lastWeek: 0 });

  it("names what's left, then celebrates", () => {
    expect(say(8, 11)).toBe("3 more orders to match your best day.");
    expect(say(10, 11)).toBe("1 more order to match your best day.");
    expect(say(11, 11)).toBe("You've matched your best day.");
    expect(say(12, 11)).toBe("New best day!");
  });

  it("has something kind to say to someone with no orders yet", () => {
    expect(say(0, 0)).toBe("Your first order today starts the count.");
  });
});
