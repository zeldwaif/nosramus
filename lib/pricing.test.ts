import { describe, it, expect } from "vitest";
import { estimateCostUsd } from "./pricing";

describe("estimateCostUsd", () => {
  it("prices input and output tokens per million", () => {
    expect(estimateCostUsd("claude-sonnet-5", 1_000_000, 0)).toBeCloseTo(3);
    expect(estimateCostUsd("claude-sonnet-5", 0, 1_000_000)).toBeCloseTo(15);
  });

  it("falls back to default rates for an unknown model", () => {
    expect(estimateCostUsd("some-future-model", 2_000_000, 0)).toBeCloseTo(6);
  });
});
