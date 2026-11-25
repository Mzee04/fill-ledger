import { afterEach, describe, expect, it, vi } from "vitest";
import { generateKeyPairSync } from "node:crypto";
import { NextRequest } from "next/server";
import { auditTransaction, priceImpact, summarize, applyBenchmark } from "@/lib/audit";
import { redact } from "@/lib/redact";
import { getOrgToken, resetTokenCacheForTests, tokenExpiry } from "@/lib/tm/auth";
import { listOrgUsers } from "@/lib/tm/client";
import { paginate } from "@/lib/paginate";
import { clearBenchmarkCacheForTests, inRange, parseRange, safeParam, withBenchmarks } from "@/lib/ledger";
import { freshness } from "@/lib/staleness";
import { auditsToCsv, csvComment } from "@/lib/csv";
import { fmtQuote } from "@/lib/format";
import { parseBasic, proxy, resetRateLimitForTests } from "@/proxy";
import { makeShareToken, readShareToken, shareLinkFor } from "@/lib/share";
import { zonedTimeToUtc, utcOffsetLabel } from "@/lib/tz";
import type { OrganizationTransaction } from "@/lib/tm/types";

afterEach(() => {
  vi.unstubAllEnvs();
  vi.unstubAllGlobals();
  resetTokenCacheForTests();
  resetRateLimitForTests();
  clearBenchmarkCacheForTests();
});

const tx = (o: Partial<NonNullable<OrganizationTransaction["order"]>>, extra: Partial<OrganizationTransaction> = {}): OrganizationTransaction => ({
  id: o.order_id ?? "o1",
  type: "order",
  status: "completed",
  created_at: "2026-11-25T14:00:00Z",
  user_id: "u1",
  external_ref_id: "client-1",
  ...extra,
  order: { order_id: "o1", asset_symbol: "NVDAC", type: "market", side: "buy", status: "complete", quote_asset: "USDC", created_at: "2026-11-25T14:00:00Z", ...o },
});

describe("price impact in quote units (ChatGPT A)", () => {
  it("is (vwap − reference) × qty: buying 1 at 120 against 100 costs 20, not 24", () => {
    expect(priceImpact("buy", 100, 120, 1)).toBe(20);
    const a = auditTransaction(tx({ price: "100", executed_vwap: "120", executed_qty: "1" }));
    expect(a.priceImpact).toBeCloseTo(20, 10);
    expect(a.slippageBps).toBeCloseTo(2000, 6);
    // the old formula (bps / 10,000 × notional) would give 24
    expect(((a.slippageBps as number) / 10_000) * (a.notional as number)).toBeCloseTo(24, 6);
  });
  it("flips the sign for sells: selling at 90 against 100 loses 10 per unit", () => {
    const a = auditTransaction(tx({ side: "sell", price: "100", executed_vwap: "90", executed_qty: "2" }));
    expect(a.priceImpact).toBeCloseTo(20, 10);
    expect(priceImpact("sell", 100, 110, 1)).toBe(-10);
  });
  it("sums into the summary and the CSV", () => {
    const s = summarize([
      auditTransaction(tx({ price: "100", executed_vwap: "120", executed_qty: "1" })),
      auditTransaction(tx({ order_id: "o2", price: "100", executed_vwap: "99", executed_qty: "1" })),
    ]);
    expect(s.priceImpactUsd).toBeCloseTo(19, 10);
    const csv = auditsToCsv([auditTransaction(tx({ price: "100", executed_vwap: "120", executed_qty: "1" }))]);
    expect(csv.split("\n")[0]).toContain("price_impact");
    expect(csv).toContain("20.000000");
  });
  it("uses the benchmark price when Gateway's price is null", () => {
    const base = auditTransaction(tx({ price: null, executed_vwap: "120", executed_qty: "1" }));
    const at = Math.floor(Date.parse("2026-11-25T14:00:00Z") / 1000);
    expect(applyBenchmark(base, { price: 100, pointUnix: at - 10 }, "ok", 120).priceImpact).toBeCloseTo(20, 10);
  });
});

describe("limit orders are price improvement, not execution quality (Claude 3)", () => {
  it("labels them limit and keeps them out of averages and counts", () => {
    const limit = auditTransaction(tx({ type: "limit", price: "100", executed_vwap: "90", executed_qty: "1" }));
    const market = auditTransaction(tx({ order_id: "o2", price: "100", executed_vwap: "100.01", executed_qty: "1" }));
    expect(limit.compareSource).toBe("limit");
    const s = summarize([limit, market]);
    expect(s.limitFills).toBe(1);
    expect(s.better + s.within + s.worse).toBe(1);
    expect(s.avgSlippageBps).toBeCloseTo(1, 6);
    expect(s.gateway.count).toBe(1);
  });
});

describe("quote-asset units (ChatGPT C)", () => {
  it("shows $ only for USD stablecoins and leaves other quotes out of $ totals", () => {
    const eur = auditTransaction(tx({ quote_asset: "EURC", price: "100", executed_vwap: "100", executed_qty: "1", fee: "0.5" }));
    const usd = auditTransaction(tx({ order_id: "o2", price: "100", executed_vwap: "100", executed_qty: "2", fee: "0.1" }));
    expect(eur.usdQuote).toBe(false);
    const s = summarize([eur, usd]);
    expect(s.notional).toBe(200);
    expect(s.fees).toBeCloseTo(0.1, 10);
    expect(s.nonUsd).toBe(1);
    expect(fmtQuote(1.5, "EURC")).toBe("1.50 EURC");
    expect(fmtQuote(1.5, "USDC")).toBe("$1.50");
  });
});

describe("redact (Claude 5)", () => {
  it("leaves id, user_id and order_id alone but redacts a JWK d and other secrets", () => {
    const text = '{"id":"a","user_id":"b","order_id":"c","d":"SECRETD","access_token":"T","nested":{"signature":"S"}}';
    const out = redact(text);
    expect(out).toContain('"id":"a"');
    expect(out).toContain('"user_id":"b"');
    expect(out).toContain('"order_id":"c"');
    expect(out).not.toContain("SECRETD");
    expect(out).not.toContain('"T"');
    expect(out).not.toContain('"S"');
    expect(redact('d="x1" id="keep"')).toBe('d="[redacted]" id="keep"');
  });
});

describe("token expiry and minting (Claude 6)", () => {
  const now = Date.parse("2026-11-25T14:00:00Z");
  it("reads the documented date-time form", () => expect(tokenExpiry("2026-11-25T15:00:00Z", now)).toBe(Date.parse("2026-11-25T15:00:00Z")));
  it("reads a number, or a string of digits, as seconds", () => {
    expect(tokenExpiry(3600, now)).toBe(now + 3_600_000);
    expect(tokenExpiry("3600", now)).toBe(now + 3_600_000);
  });
  it("falls back to 55 minutes on anything else", () => {
    expect(tokenExpiry("soon", now)).toBe(now + 55 * 60_000);
    expect(tokenExpiry(undefined, now)).toBe(now + 55 * 60_000);
    expect(tokenExpiry("2020-01-01T00:00:00Z", now)).toBe(now + 55 * 60_000);
  });

  const jwt = (org: string, n: number) => `h.${Buffer.from(JSON.stringify({ tm: { organization_id: org }, n })).toString("base64url")}.s`;
  const stubKey = () => {
    const { privateKey } = generateKeyPairSync("ec", { namedCurve: "P-256" });
    vi.stubEnv("TM_KEY_FILE", "");
    vi.stubEnv("TM_API_KEY_ID", "11111111-1111-4111-8111-111111111111");
    vi.stubEnv("TM_API_PRIVATE_KEY_JWK", JSON.stringify(privateKey.export({ format: "jwk" })));
  };

  it("mints once for concurrent callers", async () => {
    stubKey();
    let mints = 0;
    const f = vi.fn(async () => {
      mints++;
      await new Promise((r) => setTimeout(r, 5));
      return new Response(JSON.stringify({ access_token: jwt("org-1", mints), expires_in: new Date(Date.now() + 3_600_000).toISOString() }), { status: 200 });
    }) as unknown as typeof fetch;
    const [a, b, c] = await Promise.all([getOrgToken(f), getOrgToken(f), getOrgToken(f)]);
    expect(mints).toBe(1);
    expect(a.token).toBe(b.token);
    expect(c.organizationId).toBe("org-1");
  });

  it("drops the token on a 401 and retries the call once", async () => {
    stubKey();
    let mints = 0;
    let calls = 0;
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string, init?: RequestInit) => {
        if (String(url).endsWith("/v1/auth/api-key/token")) {
          mints++;
          return new Response(JSON.stringify({ access_token: jwt("org-1", mints), expires_in: new Date(Date.now() + 3_600_000).toISOString() }), { status: 200 });
        }
        calls++;
        const auth = new Headers(init?.headers).get("authorization") ?? "";
        if (auth.includes(Buffer.from(JSON.stringify({ tm: { organization_id: "org-1" }, n: 1 })).toString("base64url"))) return new Response("expired", { status: 401 });
        return new Response(JSON.stringify({ data: [{ user_id: "u1", external_ref_id: "c1" }], pagination: { next_cursor: null } }), { status: 200 });
      }),
    );
    const users = await listOrgUsers();
    expect(users.complete).toBe(true);
    expect(users.rows).toHaveLength(1);
    expect(mints).toBe(2);
    expect(calls).toBe(2);
  });
});

describe("pagination (Claude 1, ChatGPT B)", () => {
  it("follows next_cursor until it runs out", async () => {
    const pages: Record<string, { data: number[]; pagination: { next_cursor: string | null } }> = {
      "": { data: [1, 2], pagination: { next_cursor: "a" } },
      a: { data: [3], pagination: { next_cursor: "b" } },
      b: { data: [4], pagination: { next_cursor: null } },
    };
    const r = await paginate(async (c) => pages[c ?? ""]!);
    expect(r).toEqual({ rows: [1, 2, 3, 4], complete: true });
  });
  it("reports complete=false when the safety cap stops it, instead of truncating silently", async () => {
    let n = 0;
    const r = await paginate(async () => ({ data: [n], pagination: { next_cursor: `c${++n}` } }), 3);
    expect(r.rows).toHaveLength(3);
    expect(r.complete).toBe(false);
  });
  it("stops on a repeated cursor", async () => {
    const r = await paginate(async () => ({ data: [1], pagination: { next_cursor: "same" } }));
    expect(r.complete).toBe(false);
    expect(r.rows).toHaveLength(2);
  });
});

describe("benchmark lookups (Claude 7, ChatGPT F)", () => {
  const nullRef = (i: number) =>
    auditTransaction(tx({ order_id: `o${i}`, price: null, executed_vwap: "100", executed_qty: "1", economic_asset_id: "asset-1", created_at: `2026-11-25T14:00:0${i}Z` }));
  it("runs at most 4 at a time, keeps order, caches by asset and second, and counts failures", async () => {
    let inFlight = 0;
    let peak = 0;
    let calls = 0;
    const lookup = async (_ref: unknown, unix: number) => {
      calls++;
      inFlight++;
      peak = Math.max(peak, inFlight);
      await new Promise((r) => setTimeout(r, 5));
      inFlight--;
      if (unix % 10 === 9) throw new Error("timeout");
      return { price: "100", timestamp: unix - 5 };
    };
    const audits = Array.from({ length: 10 }, (_, i) => nullRef(i));
    const out = await withBenchmarks(audits, lookup);
    expect(peak).toBeLessThanOrEqual(4);
    expect(out.map((a) => a.id)).toEqual(audits.map((a) => a.id));
    const s = summarize(out);
    expect(s.benchmarkUnavailable).toBe(1);
    expect(s.benchmarked).toBe(9);
    const before = calls;
    await withBenchmarks(audits, lookup);
    expect(calls - before).toBe(1); // only the failed one is retried
  });
});

describe("dates and time zone (Claude 7, 12)", () => {
  it("rejects impossible calendar dates", () => {
    expect(parseRange({ from: "2026-02-30", to: "2026-13-01" })).toEqual({ from: null, to: null });
    expect(parseRange({ from: "2028-02-29", to: "2026-11-25" })).toEqual({ from: "2028-02-29", to: "2026-11-25" });
  });
  it("filters whole days in the report zone (default Africa/Lagos)", () => {
    const r = { from: "2026-11-25", to: "2026-11-25" };
    expect(inRange("2026-11-24T23:30:00Z", r)).toBe(true); // 00:30 WAT on the 25th
    expect(inRange("2026-11-24T22:59:59Z", r)).toBe(false);
    expect(inRange("2026-11-25T22:59:59Z", r)).toBe(true);
    expect(inRange("2026-11-25T23:00:00Z", r)).toBe(false);
  });
  it("honours another zone, daylight saving included", () => {
    expect(zonedTimeToUtc("2026-07-01", "00:00:00", "America/New_York")).toBe(Date.parse("2026-07-01T04:00:00Z"));
    expect(zonedTimeToUtc("2026-12-01", "00:00:00", "America/New_York")).toBe(Date.parse("2026-12-01T05:00:00Z"));
    expect(inRange("2026-07-01T03:59:00Z", { from: "2026-07-01", to: null }, "America/New_York")).toBe(false);
    expect(utcOffsetLabel("Africa/Lagos")).toBe("UTC+1");
  });
});

describe("freshness (Claude 15)", () => {
  it("treats a point dated after the order as missing, not fresh", () => {
    expect(freshness(1000, 1001, 120)).toBe("missing");
    expect(freshness(1000, 1000, 120)).toBe("fresh");
    expect(freshness(1000, 879, 120)).toBe("stale");
  });
});

describe("CSV metadata lines (Claude 10, ChatGPT E)", () => {
  it("strips line breaks and guards formulas", () => {
    expect(csvComment('client\r\n=HYPERLINK("x")')).toBe('# client =HYPERLINK("x")');
    expect(csvComment("=cmd")).toBe("# '=cmd");
    expect(csvComment('say "hi"')).toBe('# say "hi"');
  });
  it("cannot add a row through a header", () => {
    const csv = auditsToCsv([], ["Statement for evil\n=1+1,x"]);
    const lines = csv.trim().split("\n");
    expect(lines).toHaveLength(2);
    expect(lines[0]!.startsWith("# ")).toBe(true);
  });
  it("omits the metadata with meta=false", () => {
    const csv = auditsToCsv([], ["hello"], { meta: false });
    expect(csv.startsWith("order_id,")).toBe(true);
  });
});

describe("console auth hardening (Claude 8)", () => {
  const req = (auth?: string, ip = "1.2.3.4") =>
    new NextRequest(new URL("http://localhost/clients"), { headers: { ...(auth ? { authorization: auth } : {}), "x-forwarded-for": ip } });
  it("answers a malformed Basic header with 401, not a 500", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "live");
    vi.stubEnv("CONSOLE_PASSWORD", "pw");
    expect(parseBasic("Basic %%%")).toBeNull();
    expect(parseBasic(`Basic ${btoa("nocolon")}`)).toBeNull();
    expect(parseBasic(`Basic ${btoa("\xff\xfe:x")}`)).toBeNull();
    expect((await proxy(req("Basic %%%"))).status).toBe(401);
  });
  it("accepts passwords containing colons", () => {
    expect(parseBasic(`Basic ${btoa("ops:a:b")}`)).toEqual({ user: "ops", password: "a:b" });
  });
  it("returns 429 after 10 failed attempts from one IP", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "live");
    vi.stubEnv("CONSOLE_PASSWORD", "pw");
    for (let i = 0; i < 10; i++) expect((await proxy(req(`Basic ${btoa("admin:nope")}`))).status).toBe(401);
    expect((await proxy(req(`Basic ${btoa("admin:pw")}`))).status).toBe(429);
    expect((await proxy(req(`Basic ${btoa("admin:pw")}`, "5.6.7.8"))).headers.get("x-middleware-next")).toBe("1");
  });
});

describe("share link revocation (Claude 9)", () => {
  it("rejects links minted under an older STATEMENT_LINK_VERSION", () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    const link = shareLinkFor("u1", { from: null, to: null })!;
    expect(readShareToken(link.slice(3))?.u).toBe("u1");
    vi.stubEnv("STATEMENT_LINK_VERSION", "2");
    expect(readShareToken(link.slice(3))).toBeNull();
    expect(readShareToken(shareLinkFor("u1", { from: null, to: null })!.slice(3))?.v).toBe(2);
  });
  it("treats links without a version as version 1", () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    const t = makeShareToken({ u: "u1", exp: Math.floor(Date.now() / 1000) + 60 });
    expect(readShareToken(t)?.u).toBe("u1");
  });
});

describe("route params (Claude 11)", () => {
  it("turns malformed percent-encoding into null (404) instead of throwing", () => {
    expect(safeParam("%E0%A4%A")).toBeNull();
    expect(safeParam("dff7eb3d-0307-4598-bdec-844a7bd56fdf")).toBe("dff7eb3d-0307-4598-bdec-844a7bd56fdf");
    expect(safeParam("a%20b")).toBe("a b");
  });
});

describe("malformed URLs (Claude 11)", () => {
  it("proxy answers a broken percent-escape with 404 before Next's own param decoding can 500", async () => {
    const { wellEncoded } = await import("@/proxy");
    expect(wellEncoded("/orders/%E0%A4%A")).toBe(false);
    expect(wellEncoded("/orders/abc")).toBe(true);
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    expect((await proxy(new NextRequest(new URL("http://localhost/orders/%E0%A4%A")))).status).toBe(404);
  });
});
