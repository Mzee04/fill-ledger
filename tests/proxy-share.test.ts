import { afterEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { proxy, resetRateLimitForTests } from "@/proxy";
import { readShareToken, shareLinkFor } from "@/lib/share";

const req = (path: string, auth?: string) => new NextRequest(new URL(`http://localhost${path}`), { headers: auth ? { authorization: auth } : {} });
const basic = (u: string, p: string) => `Basic ${btoa(`${u}:${p}`)}`;
const passed = (r: Response) => r.headers.get("x-middleware-next") === "1";

afterEach(() => {
  vi.unstubAllEnvs();
  resetRateLimitForTests();
});

describe("console access (proxy)", () => {
  it("leaves sample mode public", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    expect(passed(await proxy(req("/clients")))).toBe(true);
  });
  it("locks live mode with 503 when no password is set", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "live");
    vi.stubEnv("CONSOLE_PASSWORD", "");
    expect((await proxy(req("/"))).status).toBe(503);
  });
  it("asks for Basic auth and accepts the right password only", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "live");
    vi.stubEnv("CONSOLE_USER", "ops");
    vi.stubEnv("CONSOLE_PASSWORD", "correct horse");
    expect((await proxy(req("/"))).status).toBe(401);
    expect((await proxy(req("/", basic("ops", "wrong")))).status).toBe(401);
    expect(passed(await proxy(req("/", basic("ops", "correct horse"))))).toBe(true);
  });
  it("keeps share links and health public, and CONSOLE_PUBLIC never opens live mode", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "live");
    vi.stubEnv("CONSOLE_PASSWORD", "pw");
    vi.stubEnv("CONSOLE_PUBLIC", "true");
    expect(passed(await proxy(req("/s/abc")))).toBe(true);
    expect(passed(await proxy(req("/api/health")))).toBe(true);
    expect((await proxy(req("/clients"))).status).toBe(401);
  });
  it("CONSOLE_PUBLIC opens recorded mode", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "recorded");
    vi.stubEnv("CONSOLE_PASSWORD", "pw");
    vi.stubEnv("CONSOLE_PUBLIC", "true");
    expect(passed(await proxy(req("/clients")))).toBe(true);
  });
});

describe("shareLinkFor", () => {
  it("builds a 7-day link that round-trips with the range", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    const link = shareLinkFor("user-1", { from: "2026-11-01", to: "2026-11-30" });
    expect(link).toMatch(/^\/s\//);
    const payload = readShareToken(link!.slice(3));
    expect(payload?.u).toBe("user-1");
    expect(payload?.from).toBe("2026-11-01");
    const days = ((payload?.exp ?? 0) - Date.now() / 1000) / 86400;
    expect(days).toBeGreaterThan(6.9);
    expect(days).toBeLessThanOrEqual(7);
  });
  it("is off in live mode without a secret", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "live");
    vi.stubEnv("TM_API_KEY_ID", "test-key");
    vi.stubEnv("TM_API_PRIVATE_KEY_JWK", "{}");
    vi.stubEnv("STATEMENT_LINK_SECRET", "");
    expect(shareLinkFor("user-1", { from: null, to: null })).toBeNull();
  });
  it("falls back to sample (and sample links) when live has no key", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "live");
    vi.stubEnv("TM_KEY_FILE", "");
    vi.stubEnv("TM_API_KEY_ID", "");
    vi.stubEnv("STATEMENT_LINK_SECRET", "");
    expect(shareLinkFor("user-1", { from: null, to: null })).toMatch(/^\/s\//);
  });
});
