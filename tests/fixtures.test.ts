import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { computeStats } from "@/lib/data/stats";
import type { OrganizationTransaction } from "@/lib/tm/types";

const bundle = JSON.parse(readFileSync(path.join(__dirname, "..", "fixtures", "sample", "sample-org.json"), "utf8"));

describe("sample fixtures", () => {
  it("are labeled as sample data", () => {
    expect(bundle.meta.kind).toBe("sample");
    expect(bundle.meta.label).toMatch(/SAMPLE DATA/);
    expect(bundle.meta.label).toMatch(/not real trading activity/);
  });
  it("never carry explorer links or tx hashes (no fake on-chain records)", () => {
    for (const t of bundle.transactions as OrganizationTransaction[]) {
      expect(t.explorer_url).toBeUndefined();
      expect(t.tx_hash).toBeUndefined();
      expect(t.order?.explorer_url).toBeUndefined();
      expect(t.order?.tx_hash).toBeUndefined();
    }
  });
  it("use only documented status values", () => {
    const tx = ["pending", "active", "completed", "failed", "canceled"];
    const ord = ["initialized", "pending", "cancel_pending", "complete", "canceled", "active", "failed"];
    for (const t of bundle.transactions as OrganizationTransaction[]) {
      expect(tx).toContain(t.status);
      expect(ord).toContain(t.order?.status);
    }
  });
  it("computes stats in the Gateway shape", () => {
    const newest = Math.max(...bundle.transactions.map((t: OrganizationTransaction) => Date.parse(t.created_at!)));
    const s = computeStats(bundle.transactions, "7d", new Date(newest + 60_000));
    expect(s.series).toHaveLength(7);
    expect(s.orders).toBeGreaterThan(0);
    expect(s.filled_orders).toBeLessThanOrEqual(s.orders);
    expect(Object.keys(s).sort()).toEqual(["fees", "filled_orders", "last_order_at", "orders", "series", "top_assets", "trading_users", "volume", "window"].sort());
  });
});

describe("fixtures contain no credentials", () => {
  for (const f of ["fixtures/sample/sample-org.json", "fixtures/recorded/recorded-org.json"]) {
    it(f, async () => {
      const { readFile } = await import("node:fs/promises");
      const text = await readFile(f, "utf8").catch(() => "");
      expect(text).not.toMatch(/access_token|private_key|signer_private|BEGIN [A-Z ]*KEY|eyJ[A-Za-z0-9_-]{10,}\.|"signature"|X-Stamp|authorization/i);
    });
  }
});
