import "server-only";
import { applyBenchmark, auditTransaction, needsBenchmark, summarize, type Benchmark, type OrderAudit, type AuditSummary } from "./audit";
import { getPricePoint } from "./tm/client";
import { staleAfterSeconds } from "./tm/config";
import { getTransactions, getUsers } from "./data/source";
import type { OrganizationTransaction, OrganizationUser } from "./tm/types";

export interface ClientRow {
  user: OrganizationUser;
  summary: AuditSummary;
  lastOrderAt: string | null;
  failures: number;
}

export interface DateRange {
  from: string | null;
  to: string | null;
}

export function parseRange(sp: { from?: string | string[]; to?: string | string[] }): DateRange {
  const one = (v?: string | string[]) => (Array.isArray(v) ? v[0] : v) ?? null;
  const ok = (v: string | null) => (v && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v)) ? v : null);
  return { from: ok(one(sp.from)), to: ok(one(sp.to)) };
}

export function inRange(iso: string | null, r: DateRange): boolean {
  if (!iso) return !r.from && !r.to;
  const t = Date.parse(iso);
  if (r.from && t < Date.parse(`${r.from}T00:00:00+01:00`)) return false;
  if (r.to && t > Date.parse(`${r.to}T23:59:59.999+01:00`)) return false;
  return true;
}

/**
 * For filled orders where Gateway recorded no price, looks up the public price at the order's
 * created time. Never invents a value: a failed lookup leaves the order without a comparison.
 */
export async function withBenchmarks(audits: OrderAudit[]): Promise<OrderAudit[]> {
  const limit = staleAfterSeconds();
  return Promise.all(
    audits.map(async (a) => {
      if (!needsBenchmark(a)) return a;
      const at = Math.floor(Date.parse(a.createdAt as string) / 1000);
      let lookup: Benchmark["lookup"] = "ok";
      const p = await getPricePoint({ assetId: a.economicAssetId, symbol: a.symbol }, at).catch(() => {
        lookup = "unavailable";
        return null;
      });
      const price = p ? Number(p.price) : null;
      return applyBenchmark(a, p ? { price: Number.isFinite(price) ? price : null, pointUnix: p.timestamp } : null, lookup, limit);
    }),
  );
}

export async function orgAudits(): Promise<{ audits: OrderAudit[]; raw: OrganizationTransaction[] }> {
  const raw = await getTransactions();
  return { audits: await withBenchmarks(raw.map(auditTransaction)), raw };
}

export async function clientRows(): Promise<ClientRow[]> {
  const [users, { audits }] = await Promise.all([getUsers(), orgAudits()]);
  return users
    .map((user) => {
      const mine = audits.filter((a) => a.userId === user.user_id);
      return {
        user,
        summary: summarize(mine),
        lastOrderAt: mine.reduce<string | null>((m, a) => (!m || (a.createdAt ?? "") > m ? a.createdAt : m), null),
        failures: mine.filter((a) => a.failure).length,
      };
    })
    .sort((a, b) => (b.lastOrderAt ?? "").localeCompare(a.lastOrderAt ?? ""));
}

export async function clientStatement(userId: string, range: DateRange) {
  const users = await getUsers();
  const user = users.find((u) => u.user_id === userId);
  if (!user) return null;
  const raw = await getTransactions(userId);
  const audits = (await withBenchmarks(raw.map(auditTransaction).filter((a) => inRange(a.createdAt, range)))).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  return { user, audits, summary: summarize(audits) };
}

export async function orderById(id: string) {
  const raw = await getTransactions();
  const row = raw.find((r) => (r.order?.order_id ?? r.id) === id);
  if (!row) return null;
  const [audit] = await withBenchmarks([auditTransaction(row)]);
  return { row, audit: audit! };
}
