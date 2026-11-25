import { describe, expect, it } from "vitest";
import { inferFailure } from "@/lib/failures";

describe("inferFailure", () => {
  it.each([
    ["insufficient balance", "insufficient-balance"],
    ["Order price too far from the reference price", "price-protection"],
    ["quote_stale", "quote-stale"],
    ["execution reverted: slippage", "slippage-or-liquidity"],
    ["invalid signature", "signature"],
    ["country_restricted", "country-restricted"],
    ["something new", "unknown"],
  ])("%s -> %s", (text, cat) => {
    const f = inferFailure(text, "failed");
    expect(f.category).toBe(cat);
    expect(f.inferred).toBe(true);
    expect(f.raw).toBe(text);
  });
  it("labels a canceled order with no text", () => expect(inferFailure(undefined, "canceled").category).toBe("canceled"));
});
