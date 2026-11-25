import "server-only";
import { applyBenchmark, auditTransaction, needsBenchmark, summarize, type Benchmark, type OrderAudit, type AuditSummary } from "./audit";
import { getPricePoint } from "./tm/client";
import { staleAfterSeconds } from "./tm/config";
import { getTransactionById, getTransactions, getUsers } from "./data/source";
import { mapLimit } from "./paginate";
import { reportTimeZone, zonedTimeToUtc } from "./tz";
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

/** A real calendar date in YYYY-MM-DD form (rejects 2026-02-30, which Date.parse would roll into March). */
export function isCalendarDate(v: string): boolean {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(v);
  if (!m) return false;
  const [y, mo, d] = [Number(m[1]), Number(m[2]), Number(m[3])];
  const dt = new Date(Date.UTC(y, mo - 1, d));
  return dt.getUTCFullYear() === y && dt.getUTCMonth() === mo - 1 && dt.getUTCDate() === d;
}

export function parseRange(sp: { from?: string | string[] | null; to?: string | string[] | null }): DateRange {
  const one = (v?: string | string[] | null) => (Array.isArray(v) ? v[0] : v) ?? null;
  const ok = (v: string | null) => (v && isCalendarDate(v) ? v : null);
  return { from: ok(one(sp.from)), to: ok(one(sp.to)) };
}

/** Whole calendar days in the report time zone (REPORT_TIMEZONE, default Africa/Lagos). */
export function inRange(iso: string | null, r: DateRange, tz = reportTimeZone()): boolean {
  if (!iso) return !r.from && !r.to;
  const t = Date.parse(iso);
  if (r.from && t < zonedTimeToUtc(r.from, "00:00:00", tz)) return false;
  if (r.to && t >= zonedTimeToUtc(r.to, "00:00:00", tz) + 86_400_000) return false;
  return true;
}

/** Benchmarks looked up at once. The public price endpoint is shared, so stay polite. */
export const BENCHMARK_CONCURRENCY = 4;

/**
 * Price points by asset and second. A historical point does not change, so a successful answer is kept
 * for an hour; failures are not cached so the next page load retries them.
 */
const pointCache = new Map<string, { at: number; value: { price: number | null; pointUnix: number | null } | null }>();
const POINT_TTL_MS = 3_600_000;

export function clearBenchmarkCacheForTests() {
  pointCache.clear();
}

type PointLookup = (ref: { assetId: string | null; symbol: string }, unix: number) => Promise<{ price: string; timestamp: number } | null>;

/**
 * For filled orders where Gateway recorded no price, looks up the public price at the order's created
 * time, at most BENCHMARK_CONCURRENCY at a time. Never invents a value: a failed lookup leaves the order
 * without a comparison and is counted as unavailable.
 */
export async function withBenchmarks(audits: OrderAudit[], lookupImpl: PointLookup = getPricePoint): Promise<OrderAudit[]> {
  const limit = staleAfterSeconds();
  return mapLimit(audits, BENCHMARK_CONCURRENCY, async (a) => {
    if (!needsBenchmark(a)) return a;
    const at = Math.floor(Date.parse(a.createdAt as string) / 1000);
    const key = `${a.economicAssetId ?? a.symbol}|${at}`;
    const hit = pointCache.get(key);
    if (hit && Date.now() - hit.at < POINT_TTL_MS) return applyBenchmark(a, hit.value, "ok", limit);
    let lookup: Benchmark["lookup"] = "ok";
    const p = await lookupImpl({ assetId: a.economicAssetId, symbol: a.symbol }, at).catch(() => {
      lookup = "unavailable";
      return null;
    });
    const price = p ? Number(p.price) : null;
    const value = p ? { price: price !== null && Number.isFinite(price) ? price : null, pointUnix: p.timestamp } : null;
    if (lookup === "ok") pointCache.set(key, { at: Date.now(), value });
    return applyBenchmark(a, value, lookup, limit);
  });
}

export interface Audits {
  audits: OrderAudit[];
  raw: OrganizationTransaction[];
  /** False when Gateway pagination hit the safety cap, so totals may be missing rows. */
  complete: boolean;
}

export async function orgAudits(): Promise<Audits> {
  const { rows, complete } = await getTransactions();
  return { audits: await withBenchmarks(rows.map(auditTransaction)), raw: rows, complete };
}

export async function clientRows(): Promise<{ rows: ClientRow[]; complete: boolean }> {
  const [users, org] = await Promise.all([getUsers(), orgAudits()]);
  const rows = users.rows
    .map((user) => {
      const mine = org.audits.filter((a) => a.userId === user.user_id);
      return {
        user,
        summary: summarize(mine),
        lastOrderAt: mine.reduce<string | null>((m, a) => (!m || (a.createdAt ?? "") > m ? a.createdAt : m), null),
        failures: mine.filter((a) => a.failure).length,
      };
    })
    .sort((a, b) => (b.lastOrderAt ?? "").localeCompare(a.lastOrderAt ?? ""));
  return { rows, complete: users.complete && org.complete };
}

export async function clientStatement(userId: string, range: DateRange) {
  const users = await getUsers();
  const user = users.rows.find((u) => u.user_id === userId);
  if (!user) return null;
  const tx = await getTransactions(userId);
  const audits = (await withBenchmarks(tx.rows.map(auditTransaction).filter((a) => inRange(a.createdAt, range)))).sort((a, b) =>
    (b.createdAt ?? "").localeCompare(a.createdAt ?? ""),
  );
  return { user, audits, summary: summarize(audits), complete: tx.complete };
}

export async function orderById(id: string) {
  const row = await getTransactionById(id);
  if (!row) return null;
  const [audit] = await withBenchmarks([auditTransaction(row)]);
  return { row, audit: audit! };
}

/** Route params arrive percent-decoded by Next; a malformed sequence must be a 404, never a 500. */
export function safeParam(v: string): string | null {
  if (!v || v.length > 200) return null;
  if (!/%[0-9A-Fa-f]{2}/.test(v)) return v;
  try {
    return decodeURIComponent(v);
  } catch {
    return null;
  }
}
