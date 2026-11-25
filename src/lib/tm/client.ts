import "server-only";
import { TM_API_BASE } from "./config";
import { getOrgToken } from "./auth";
import { redact } from "../redact";
import type {
  AssetItem,
  ListOrganizationTransactionsResponse,
  OrganizationTransaction,
  OrganizationTransactionStats,
  OrganizationUser,
  OrganizationUserPage,
  PricePoint,
  StatsWindow,
} from "./types";

export class GatewayError extends Error {
  constructor(public status: number, message: string) {
    super(message);
  }
}

const USER_AGENT = "fill-ledger/0.1 (read-only reporting console)";

async function call<T>(path: string, init: { auth: boolean; revalidate?: number; timeoutMs?: number }): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json", "user-agent": USER_AGENT };
  if (init.auth) headers.authorization = `Bearer ${(await getOrgToken()).token}`;
  const res = await fetch(`${TM_API_BASE}${path}`, {
    headers,
    signal: AbortSignal.timeout(init.timeoutMs ?? 15_000),
    ...(init.auth ? { cache: "no-store" as const } : { next: { revalidate: init.revalidate ?? 60 } }),
  });
  if (!res.ok) {
    const text = redact(await res.text()).slice(0, 300);
    throw new GatewayError(res.status, `${res.status} on ${path.split("?")[0]}: ${text}`);
  }
  return (await res.json()) as T;
}

/** GET /v1/gateway/organizations/{organization_id}/transactions/stats?window= */
export async function getOrgStats(window: StatsWindow): Promise<OrganizationTransactionStats> {
  const { organizationId } = await getOrgToken();
  return call(`/v1/gateway/organizations/${organizationId}/transactions/stats?window=${window}`, { auth: true });
}

/** GET /v1/gateway/organizations/{organization_id}/transactions, following next_cursor (limit max 100). */
export async function listOrgTransactions(opts: { userId?: string; maxPages?: number } = {}): Promise<OrganizationTransaction[]> {
  const { organizationId } = await getOrgToken();
  const out: OrganizationTransaction[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < (opts.maxPages ?? 20); page++) {
    const q = new URLSearchParams({ limit: "100" });
    q.append("type", "order");
    if (opts.userId) q.append("user_id", opts.userId);
    if (cursor) q.set("cursor", cursor);
    const body: ListOrganizationTransactionsResponse = await call(
      `/v1/gateway/organizations/${organizationId}/transactions?${q}`,
      { auth: true },
    );
    out.push(...(body.data ?? []));
    cursor = body.pagination?.next_cursor ?? null;
    if (!cursor) break;
  }
  return out;
}

/** GET /v1/account/organizations/{organization_id}/users, following next_cursor. */
export async function listOrgUsers(maxPages = 20): Promise<OrganizationUser[]> {
  const { organizationId } = await getOrgToken();
  const out: OrganizationUser[] = [];
  let cursor: string | null = null;
  for (let page = 0; page < maxPages; page++) {
    const q = new URLSearchParams();
    if (cursor) q.set("cursor", cursor);
    const body: OrganizationUserPage = await call(`/v1/account/organizations/${organizationId}/users?${q}`, { auth: true });
    out.push(...body.data);
    cursor = body.pagination?.next_cursor ?? null;
    if (!cursor) break;
  }
  return out;
}

/**
 * GET /v1/gateway/assets (no key needed). The catalog is ~3 MB, which is over Next's 2 MB data-cache
 * limit, so it is kept in process memory for an hour instead.
 */
let assetCache: { at: number; data: AssetItem[] } | null = null;
let assetInflight: Promise<AssetItem[]> | null = null;
export async function listAssets(): Promise<AssetItem[]> {
  if (assetCache && Date.now() - assetCache.at < 3_600_000) return assetCache.data;
  assetInflight ??= (async () => {
    try {
      const res = await fetch(`${TM_API_BASE}/v1/gateway/assets`, {
        headers: { accept: "application/json", "user-agent": USER_AGENT },
        cache: "no-store",
        signal: AbortSignal.timeout(15_000),
      });
      if (!res.ok) throw new GatewayError(res.status, `${res.status} on /v1/gateway/assets`);
      const body = (await res.json()) as { data: AssetItem[] };
      assetCache = { at: Date.now(), data: body.data };
      return body.data;
    } finally {
      assetInflight = null;
    }
  })();
  return assetInflight;
}

/**
 * GET /v1/defi/market/prices/history/point?asset_id=|symbol=&timestamp= (no key needed).
 * The docs prefer asset_id (the backend id, which is the catalog's economic_asset_id); symbol is deprecated
 * but still answers, so it is the fallback.
 */
export async function getPricePoint(ref: string | { assetId?: string | null; symbol?: string | null }, unixSeconds: number): Promise<PricePoint | null> {
  const r = typeof ref === "string" ? { symbol: ref } : ref;
  const q = new URLSearchParams();
  if (r.assetId) q.set("asset_id", r.assetId);
  else if (r.symbol) q.set("symbol", r.symbol);
  else return null;
  q.set("timestamp", String(Math.floor(unixSeconds)));
  try {
    return await call<PricePoint>(`/v1/defi/market/prices/history/point?${q}`, { auth: false, revalidate: 300, timeoutMs: 5_000 });
  } catch (e) {
    if (e instanceof GatewayError && (e.status === 404 || e.status === 400)) return null;
    throw e;
  }
}
