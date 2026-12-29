import { describe, it, expect } from "vitest";
import { cacheKeys } from "./query-cache";

describe("cacheKeys", () => {
  it("treats whitespace and case differences as the same question", () => {
    const a = cacheKeys({ userId: "u1", message: "What is   attention?" });
    const b = cacheKeys({ userId: "u1", message: "  what is attention? " });
    expect(a.queryHash).toBe(b.queryHash);
  });

  it("never shares a cache entry between users", () => {
    const a = cacheKeys({ userId: "u1", message: "same question" });
    const b = cacheKeys({ userId: "u2", message: "same question" });
    expect(a.queryHash).not.toBe(b.queryHash);
  });

  it("ignores the order papers were selected in", () => {
    const a = cacheKeys({ userId: "u1", message: "q", paperIds: ["p2", "p1"] });
    const b = cacheKeys({ userId: "u1", message: "q", paperIds: ["p1", "p2"] });
    expect(a.paperIdsHash).toBe(b.paperIdsHash);
  });

  it("keeps whole-library and scoped searches apart", () => {
    const all = cacheKeys({ userId: "u1", message: "q" });
    const scoped = cacheKeys({ userId: "u1", message: "q", paperIds: ["p1"] });
    expect(all.paperIdsHash).not.toBe(scoped.paperIdsHash);
  });
});
