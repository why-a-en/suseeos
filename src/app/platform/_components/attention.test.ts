import { describe, expect, it } from "vitest";
import { needsAttention } from "./attention";

const store = (name: string, over: object = {}) => ({
  name,
  status: "active" as "active" | "suspended",
  memberCount: 0,
  nextInviteExpiresAt: null as Date | null,
  ...over,
});

describe("needsAttention", () => {
  it("orders suspended, then invites by expiry, then lapsed, and skips healthy Stores", () => {
    const result = needsAttention([
      store("lapsed"),
      store("later", { nextInviteExpiresAt: new Date("2026-12-20") }),
      store("healthy", { memberCount: 3 }),
      store("sooner", { nextInviteExpiresAt: new Date("2026-12-12") }),
      store("suspended", { status: "suspended", memberCount: 2 }),
    ]);
    expect(result.map((a) => [a.store.name, a.kind])).toEqual([
      ["suspended", "suspended"],
      ["sooner", "invite"],
      ["later", "invite"],
      ["lapsed", "lapsed"],
    ]);
  });
});
