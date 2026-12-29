import { describe, it, expect, vi, beforeEach } from "vitest";

vi.mock("./arxiv", () => ({
  normalizeArxivId: (id: string) => id,
  getArxivPaper: vi.fn(async (id: string) => ({ source: "arxiv", id })),
}));
vi.mock("./semanticScholar", () => ({
  getSemanticScholarPaper: vi.fn(async (id: string) => ({ source: "s2", id })),
}));

import { resolveIdentifier } from "./resolve";
import { getArxivPaper } from "./arxiv";
import { getSemanticScholarPaper } from "./semanticScholar";

describe("resolveIdentifier", () => {
  beforeEach(() => vi.clearAllMocks());

  it.each([
    "1706.03762",
    "arXiv:1706.03762v5",
    "https://arxiv.org/abs/1706.03762",
    "https://arxiv.org/pdf/1706.03762v7",
  ])("recognizes the arXiv id in %s", async (input) => {
    await resolveIdentifier(input);
    expect(getArxivPaper).toHaveBeenCalledWith("1706.03762");
  });

  it("looks up DOIs through Semantic Scholar", async () => {
    await resolveIdentifier("https://doi.org/10.1038/nature14539");
    expect(getSemanticScholarPaper).toHaveBeenCalledWith("DOI:10.1038/nature14539");
  });

  it("accepts a raw 40-character Semantic Scholar paper id", async () => {
    const id = "649def34f8be52c8b66281af98ae884c09aef38b";
    await resolveIdentifier(id);
    expect(getSemanticScholarPaper).toHaveBeenCalledWith(id);
  });

  it("returns null for input it can't identify", async () => {
    expect(await resolveIdentifier("attention is all you need")).toBeNull();
  });
});
