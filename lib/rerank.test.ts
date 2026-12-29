import { describe, it, expect, vi, afterEach } from "vitest";
import { rerank } from "./rerank";

describe("rerank", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("returns an empty list for no candidates without calling the API", async () => {
    const fetchSpy = vi.fn();
    vi.stubGlobal("fetch", fetchSpy);
    expect(await rerank("q", [], 5)).toEqual([]);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("degrades to null (keep fused order) when no API key is configured", async () => {
    vi.stubEnv("VOYAGE_API_KEY", "");
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await rerank("q", [{ id: "a", content: "x" }], 5)).toBeNull();
  });
});
