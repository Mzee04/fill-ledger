import { describe, expect, it } from "vitest";
import { ageLabel, freshness } from "@/lib/staleness";
import { issuerSiblings, underlyingKey } from "@/lib/issuers";
import type { AssetItem } from "@/lib/tm/types";

describe("freshness", () => {
  it("fresh inside the threshold", () => expect(freshness(1000, 900, 900)).toBe("fresh"));
  it("stale beyond the threshold", () => expect(freshness(10_000, 900, 900)).toBe("stale"));
  it("missing without a point", () => expect(freshness(1000, null, 900)).toBe("missing"));
  it("formats ages", () => {
    expect(ageLabel(30)).toBe("30s");
    expect(ageLabel(3600 * 32.7)).toBe("32.7 h");
  });
});

const cat: AssetItem[] = [
  { id: "1", symbol: "NVDA", name: "NVIDIA", issuer: "robinhood", chain: "robinhood", venue: "defi", asset_class: "stock" },
  { id: "2", symbol: "NVDA", name: "NVIDIA", issuer: "robinhood", chain: null, venue: "cefi", asset_class: "stock" },
  { id: "3", symbol: "NVDAC", name: "NVIDIA", issuer: "coinbase", chain: "base", venue: "defi", asset_class: "stock" },
  { id: "4", symbol: "NVDAon", name: "NVIDIA (Ondo Tokenized)", issuer: "ondo", chain: "solana", venue: "defi", asset_class: "stock" },
  { id: "5", symbol: "AAPLX", name: "Apple xStock", issuer: "xstocks", chain: "solana", venue: "defi", asset_class: "stock" },
  { id: "6", symbol: "SOL", name: "Solana", chain: "solana", venue: "defi", asset_class: "crypto" },
];

describe("issuerSiblings", () => {
  it("normalises issuer suffixes", () => {
    expect(underlyingKey("NVIDIA (Ondo Tokenized)")).toBe("nvidia");
    expect(underlyingKey("Apple xStock")).toBe("apple");
  });
  it("groups the same stock across issuers, own symbol first", () => {
    const s = issuerSiblings(cat, "NVDAC");
    expect(s.map((x) => x.symbol)).toEqual(["NVDAC", "NVDA", "NVDAon"]);
    expect(s.find((x) => x.symbol === "NVDA")?.venues.sort()).toEqual(["cefi", "defi"]);
  });
  it("does not group crypto", () => expect(issuerSiblings(cat, "SOL")).toHaveLength(1));
});
