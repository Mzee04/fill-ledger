import { afterEach, describe, expect, it, vi } from "vitest";
import { clientRows, clientStatement, orderById, orgAudits } from "@/lib/ledger";
import { getTransactions, getUsers, windowAnchor } from "@/lib/data/source";
import { GET as exportOrg } from "@/app/api/export/org/route";
import { GET as exportClient } from "@/app/api/export/[userId]/route";

afterEach(() => vi.unstubAllEnvs());

describe("ledger over the bundled fixtures (Claude 16)", () => {
  it("reads sample users and orders as complete pages", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    const users = await getUsers();
    const tx = await getTransactions();
    expect(users.complete && tx.complete).toBe(true);
    expect(tx.rows.length).toBeGreaterThan(0);
    const { rows, complete } = await clientRows();
    expect(complete).toBe(true);
    expect(rows.reduce((s, r) => s + r.summary.orders, 0)).toBe(tx.rows.length);
  });
  it("finds one order by id and returns null for an unknown one", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    const { audits } = await orgAudits();
    const first = audits[0]!;
    expect((await orderById(first.id))?.audit.id).toBe(first.id);
    expect(await orderById("00000000-0000-4000-8000-000000000000")).toBeNull();
  });
  it("recorded mode: the four real orders, all price null, and the window ends at capture time", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "recorded");
    const tx = await getTransactions();
    expect(tx.rows).toHaveLength(4);
    expect(tx.rows.every((r) => r.order?.price === null || r.order?.price === undefined)).toBe(true);
    expect((await windowAnchor()).toISOString()).toBe("2026-11-25T14:52:25.184Z");
  });
  it("statement date filter keeps only that day", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    const users = await getUsers();
    const s = await clientStatement(users.rows[0]!.user_id, { from: "1999-01-01", to: "1999-01-01" });
    expect(s?.audits).toHaveLength(0);
  });
});

describe("CSV routes", () => {
  const ctx = (userId: string) => ({ params: Promise.resolve({ userId }) });
  it("org export is labeled sample in sample mode and has the price_impact column", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    const res = await exportOrg(new Request("http://localhost/api/export/org"));
    const text = await res.text();
    expect(res.headers.get("content-disposition")).toContain("SAMPLE");
    expect(text).toContain("# SAMPLE DATA");
    expect(text).toContain("price_impact");
    const plain = await (await exportOrg(new Request("http://localhost/api/export/org?meta=0"))).text();
    expect(plain.startsWith("order_id,")).toBe(true);
  });
  it("client export: 404 for unknown or malformed ids, never a 500", async () => {
    vi.stubEnv("FILL_LEDGER_MODE", "sample");
    expect((await exportClient(new Request("http://localhost/api/export/x"), ctx("%E0%A4%A"))).status).toBe(404);
    expect((await exportClient(new Request("http://localhost/api/export/x"), ctx("nobody"))).status).toBe(404);
    const users = await getUsers();
    const ok = await exportClient(new Request(`http://localhost/api/export/${users.rows[0]!.user_id}?from=2026-02-30`), ctx(users.rows[0]!.user_id));
    expect(ok.status).toBe(200);
    expect(await ok.text()).toContain("Period: start to today (WAT, Africa/Lagos, UTC+1)");
  });
});
