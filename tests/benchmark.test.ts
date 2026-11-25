import { describe, expect, it } from "vitest";
import { applyBenchmark, auditTransaction, needsBenchmark, summarize } from "@/lib/audit";
import { auditsToCsv } from "@/lib/csv";
import type { OrganizationTransaction } from "@/lib/tm/types";

// Shape of the real recorded NVDAX buy: Gateway returned order.price = null.
const created = "2026-11-25T14:36:22.614328Z";
const at = Math.floor(Date.parse(created) / 1000);
const row: OrganizationTransaction = {
  id: "d171658e-589a-49c6-886a-777e3e34119c",
  type: "order",
  status: "completed",
  created_at: created,
  user_id: "u1",
  external_ref_id: "demo-client-1",
  order: {
    order_id: "d171658e-589a-49c6-886a-777e3e34119c",
    asset_symbol: "NVDAX",
    economic_asset_id: "ff98fe4c-ca30-4d08-b74d-72abbabe99bc",
    type: "market",
    side: "buy",
    price: null,
    executed_qty: "0.01399055",
    executed_vwap: "142.953636561822",
    fee: "0.01",
    quote_asset: "USDC",
    status: "complete",
    created_at: created,
  },
};

describe("null Gateway reference price", () => {
  const base = auditTransaction(row);

  it("never invents a reference", () => {
    expect(base.referencePrice).toBeNull();
    expect(base.comparePrice).toBeNull();
    expect(base.slippageBps).toBeNull();
    expect(base.verdict).toBe("no-reference");
    expect(base.economicAssetId).toBe("ff98fe4c-ca30-4d08-b74d-72abbabe99bc");
    expect(needsBenchmark(base)).toBe(true);
  });

  it("uses a fresh public benchmark, labeled as a benchmark", () => {
    const a = applyBenchmark(base, { price: 142.9, pointUnix: at - 30 }, "ok", 900);
    expect(a.compareSource).toBe("benchmark");
    expect(a.referencePrice).toBeNull();
    expect(a.comparePrice).toBe(142.9);
    expect(a.slippageBps).toBeCloseTo(((142.953636561822 - 142.9) / 142.9) * 10_000, 6);
    expect(a.verdict).toBe("within");
    expect(a.benchmark?.freshness).toBe("fresh");
    expect(summarize([a]).benchmarked).toBe(1);
  });

  it("shows a stale benchmark but does not compare against it", () => {
    const a = applyBenchmark(base, { price: 165.685058523229, pointUnix: 1795480672 }, "ok", 900);
    expect(a.benchmark?.freshness).toBe("stale");
    expect(a.benchmark?.price).toBe(165.685058523229);
    expect(a.compareSource).toBeNull();
    expect(a.slippageBps).toBeNull();
    expect(a.verdict).toBe("no-reference");
  });

  it("records a missing or failed lookup as n/a", () => {
    const none = applyBenchmark(base, null, "ok", 900);
    expect(none.benchmark?.lookup).toBe("none");
    expect(none.benchmark?.freshness).toBe("missing");
    expect(none.slippageBps).toBeNull();
    const failed = applyBenchmark(base, null, "unavailable", 900);
    expect(failed.benchmark?.lookup).toBe("unavailable");
  });

  it("leaves orders that have a Gateway price alone", () => {
    const withRef = auditTransaction({ ...row, order: { ...row.order, price: "142.90" } });
    expect(needsBenchmark(withRef)).toBe(false);
    expect(applyBenchmark(withRef, { price: 1, pointUnix: at }, "ok", 900)).toBe(withRef);
    expect(withRef.compareSource).toBe("gateway");
  });

  it("labels the benchmark in the CSV", () => {
    const csv = auditsToCsv([applyBenchmark(base, { price: 142.9, pointUnix: at - 30 }, "ok", 900)]);
    expect(csv).toContain("benchmark (public price at order time, not Gateway reference)");
    const stale = auditsToCsv([applyBenchmark(base, { price: 165.68, pointUnix: 1795480672 }, "ok", 900)]);
    expect(stale).toContain(",stale,");
  });
});

describe("sell against a benchmark", () => {
  it("is worse for the client when the sell fills below the benchmark", () => {
    const sell = auditTransaction({
      ...row,
      id: "dff7eb3d",
      order: { ...row.order, order_id: "dff7eb3d", side: "sell", asset_symbol: "NVDAC", executed_qty: "0.0083927", executed_vwap: "142.267565860807", fee: "0.002392" },
    });
    const a = applyBenchmark(sell, { price: 142.96560946701, pointUnix: at - 20 }, "ok", 900);
    expect(a.compareSource).toBe("benchmark");
    expect(a.slippageBps).toBeGreaterThan(40);
    expect(a.verdict).toBe("worse");
  });
});

describe("recorded fixture", () => {
  it("holds only real orders with explorer links and documented fields", async () => {
    const { readFile } = await import("node:fs/promises");
    const b = JSON.parse(await readFile("fixtures/recorded/recorded-org.json", "utf8"));
    expect(b.meta.kind).toBe("recorded");
    expect(b.transactions.length).toBeGreaterThanOrEqual(1);
    for (const t of b.transactions) {
      expect(t.explorer_url).toMatch(/^https:\/\/(solscan\.io|basescan\.org)\/tx\//);
      expect(t.order.order_id).toBe(t.id);
      expect(t.external_ref_id).toBe("demo-client-1");
    }
  });
});
