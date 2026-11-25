import { describe, expect, it } from "vitest";
import { auditTransaction, slippageBps, summarize } from "@/lib/audit";
import type { OrganizationTransaction } from "@/lib/tm/types";

const base = (o: Partial<NonNullable<OrganizationTransaction["order"]>>, extra: Partial<OrganizationTransaction> = {}): OrganizationTransaction => ({
  id: "o1",
  type: "order",
  status: "completed",
  user_id: "u1",
  external_ref_id: "client-1",
  order: { order_id: "o1", type: "market", side: "buy", price: "100", executed_vwap: "100.1", executed_qty: "2", fee: "0.4", asset_symbol: "NVDAC", venue: "defi", chain: "base", ...o },
  ...extra,
});

describe("slippageBps", () => {
  it("is positive when a buy pays above reference", () => expect(slippageBps("buy", 100, 100.1)).toBeCloseTo(10));
  it("is positive when a sell receives below reference", () => expect(slippageBps("sell", 100, 99.9)).toBeCloseTo(10));
  it("is negative for price improvement", () => expect(slippageBps("buy", 100, 99.95)).toBeCloseTo(-5));
});

describe("auditTransaction", () => {
  it("computes notional, fee bps and verdict from Gateway fields", () => {
    const a = auditTransaction(base({}));
    expect(a.notional).toBeCloseTo(200.2);
    expect(a.feeBps).toBeCloseTo((0.4 / 200.2) * 10_000);
    expect(a.slippageBps).toBeCloseTo(10);
    expect(a.verdict).toBe("worse");
    expect(a.referenceKind).toBe("reference");
  });
  it("treats limit orders' price as the limit", () => {
    const a = auditTransaction(base({ type: "limit", price: "101", executed_vwap: "100.5" }));
    expect(a.referenceKind).toBe("limit");
    expect(a.verdict).toBe("better");
  });
  it("marks zero-fill orders unfilled and infers the failure", () => {
    const a = auditTransaction(base({ executed_qty: "0", executed_vwap: "0", fee: "0", failure_reason: "insufficient balance", status: "failed" }, { status: "failed" }));
    expect(a.verdict).toBe("unfilled");
    expect(a.slippageBps).toBeNull();
    expect(a.failure?.category).toBe("insufficient-balance");
    expect(a.failure?.inferred).toBe(true);
  });
  it("handles a missing reference price", () => {
    expect(auditTransaction(base({ price: null })).verdict).toBe("no-reference");
  });
  it("summarizes with notional-weighted slippage", () => {
    const s = summarize([auditTransaction(base({})), auditTransaction(base({ order_id: "o2", executed_vwap: "100", executed_qty: "8" }))]);
    expect(s.filled).toBe(2);
    expect(s.avgSlippageBps).toBeCloseTo((10 * 200.2) / (200.2 + 800));
    expect(s.worstSlippageBps).toBeCloseTo(10);
  });
});
