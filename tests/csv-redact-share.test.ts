import { describe, expect, it, beforeAll } from "vitest";
import { csvCell, auditsToCsv } from "@/lib/csv";
import { redact } from "@/lib/redact";
import { auditTransaction } from "@/lib/audit";

describe("csv", () => {
  it("quotes commas and quotes", () => expect(csvCell('a,"b"')).toBe('"a,""b"""'));
  it("neutralises formulas but keeps negative numbers", () => {
    expect(csvCell("=HYPERLINK(1)")).toBe("'=HYPERLINK(1)");
    expect(csvCell("-12.5")).toBe("-12.5");
  });
  it("labels inferred categories and writes header comments", () => {
    const a = auditTransaction({ id: "x", type: "order", status: "failed", user_id: "u", external_ref_id: "c", order: { order_id: "x", failure_reason: "insufficient balance", executed_qty: "0" } });
    const csv = auditsToCsv([a], ["SAMPLE DATA"]);
    expect(csv.split("\n")[0]).toBe("# SAMPLE DATA");
    expect(csv).toContain("insufficient-balance (inferred)");
  });
});

describe("redact", () => {
  it("removes bearer tokens, JWTs and key fields", () => {
    const out = redact('Bearer abc.def.ghi {"private_key":"secret","signature":"sig"} eyJhbGciOiJFUzI1NiJ9.eyJzdWIiOiIxMjM0NTYifQ.c2lnbmF0dXJlMTIz');
    expect(out).not.toContain("secret");
    expect(out).not.toContain("sig\"");
    expect(out).not.toContain("abc.def.ghi");
    expect(out).toContain("[redacted-jwt]");
  });
});

describe("share tokens", () => {
  let mod: typeof import("@/lib/share");
  beforeAll(async () => {
    process.env.FILL_LEDGER_MODE = "sample";
    mod = await import("@/lib/share");
  });
  it("round-trips and rejects tampering or expiry", () => {
    const key = "x".repeat(32);
    const t = mod.makeShareToken({ u: "user-1", exp: Math.floor(Date.now() / 1000) + 60 }, key);
    expect(mod.readShareToken(t, key)?.u).toBe("user-1");
    expect(mod.readShareToken(t.replace(/.$/, (c) => (c === "A" ? "B" : "A")), key)).toBeNull();
    expect(mod.readShareToken(t, "y".repeat(32))).toBeNull();
    const old = mod.makeShareToken({ u: "user-1", exp: 1 }, key);
    expect(mod.readShareToken(old, key)).toBeNull();
  });
});
