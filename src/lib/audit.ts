import type { OrganizationTransaction } from "./tm/types";
import { inferFailure, type InferredFailure } from "./failures";
import { freshness, type Freshness } from "./staleness";

export type AuditVerdict = "better" | "within" | "worse" | "unfilled" | "no-reference";

export interface OrderAudit {
  id: string;
  userId: string;
  externalRefId: string;
  createdAt: string | null;
  completedAt: string | null;
  symbol: string;
  side: "buy" | "sell" | null;
  orderType: "market" | "limit" | null;
  venue: string | null;
  chain: string | null;
  status: string;
  /** Gateway's order.price: reference price at creation for market orders, the limit price for limit orders. Null when Gateway recorded none. */
  referencePrice: number | null;
  referenceKind: "reference" | "limit" | null;
  /** The price slippage is measured against: Gateway's own price, or a fresh public benchmark when Gateway has none. */
  comparePrice: number | null;
  compareSource: "gateway" | "benchmark" | null;
  /** Public price at order time, looked up only when Gateway's price is null. */
  benchmark: Benchmark | null;
  assetId: string | null;
  economicAssetId: string | null;
  executedVwap: number | null;
  executedQty: number | null;
  notional: number | null;
  fee: number | null;
  feeBps: number | null;
  quoteAsset: string | null;
  /** Signed so that a positive number always means the client did worse than the reference. */
  slippageBps: number | null;
  verdict: AuditVerdict;
  explorerUrl: string | null;
  txHash: string | null;
  failure: InferredFailure | null;
  placedBy: string | null;
}

export interface Benchmark {
  /** Always the public per-asset price endpoint, never a Gateway reference. */
  source: "public-price-point";
  price: number | null;
  pointUnix: number | null;
  requestedUnix: number;
  ageSeconds: number | null;
  freshness: Freshness;
  /** ok = a price came back; none = no price recorded; unavailable = timeout or server error. */
  lookup: "ok" | "none" | "unavailable";
}

/** Slippage tolerance shown as "within" (bps). Purely a display band, not a True Markets rule. */
export const WITHIN_BAND_BPS = 5;

export function num(v: string | null | undefined): number | null {
  if (v === null || v === undefined || v === "") return null;
  const n = Number(v);
  return Number.isFinite(n) ? n : null;
}

/** Positive = worse for the client. Buy: paid above reference. Sell: received below reference. */
export function slippageBps(side: "buy" | "sell", reference: number, vwap: number): number {
  const raw = ((vwap - reference) / reference) * 10_000;
  return side === "buy" ? raw : -raw;
}

export function auditTransaction(t: OrganizationTransaction): OrderAudit {
  const o = t.order ?? {};
  const side = o.side ?? null;
  const ref = num(o.price);
  const vwap = num(o.executed_vwap);
  const qty = num(o.executed_qty);
  const fee = num(o.fee);
  const filled = (qty ?? 0) > 0 && vwap !== null && vwap > 0;
  const notional = filled ? (qty as number) * (vwap as number) : null;
  const { bps, verdict } = judge(filled, side, ref !== null && ref > 0 ? ref : null, vwap);
  const failureText = o.failure_reason ?? t.failure_reason;
  const isFailed = t.status === "failed" || t.status === "canceled" || o.status === "failed" || o.status === "canceled";
  return {
    id: o.order_id ?? t.id ?? "unknown",
    userId: t.user_id,
    externalRefId: t.external_ref_id,
    createdAt: o.created_at ?? t.created_at ?? null,
    completedAt: t.completed_at ?? null,
    symbol: o.asset_symbol ?? t.asset_symbol ?? o.base_asset ?? "?",
    side,
    orderType: o.type ?? null,
    venue: o.venue ?? null,
    chain: o.chain ?? null,
    status: t.status ?? o.status ?? "unknown",
    referencePrice: ref,
    referenceKind: ref === null ? null : o.type === "limit" ? "limit" : "reference",
    comparePrice: ref !== null && ref > 0 ? ref : null,
    compareSource: ref !== null && ref > 0 ? "gateway" : null,
    benchmark: null,
    assetId: o.asset_id ?? t.asset_id ?? null,
    economicAssetId: o.economic_asset_id ?? null,
    executedVwap: vwap,
    executedQty: qty,
    notional,
    fee,
    feeBps: fee !== null && notional ? (fee / notional) * 10_000 : null,
    quoteAsset: o.quote_asset ?? null,
    slippageBps: bps,
    verdict,
    explorerUrl: o.explorer_url ?? t.explorer_url ?? null,
    txHash: o.tx_hash ?? t.tx_hash ?? null,
    failure: isFailed || failureText ? inferFailure(failureText, t.status ?? o.status) : null,
    placedBy: o.placed_by ?? null,
  };
}

function judge(filled: boolean, side: "buy" | "sell" | null, ref: number | null, vwap: number | null): { bps: number | null; verdict: AuditVerdict } {
  if (!filled) return { bps: null, verdict: "unfilled" };
  if (ref === null || !side || vwap === null) return { bps: null, verdict: "no-reference" };
  const bps = slippageBps(side, ref, vwap);
  return { bps, verdict: bps < -WITHIN_BAND_BPS ? "better" : bps > WITHIN_BAND_BPS ? "worse" : "within" };
}

/** True when Gateway recorded no price for a filled order, so a public benchmark should be looked up. */
export function needsBenchmark(a: OrderAudit): boolean {
  return a.compareSource === null && a.verdict === "no-reference" && a.createdAt !== null;
}

/**
 * Attaches the public price at order time. It is used for slippage only when it is fresh (within
 * staleAfterSeconds of the order); a stale or missing point is shown but never compared.
 */
export function applyBenchmark(
  a: OrderAudit,
  point: { price: number | null; pointUnix: number | null } | null,
  lookup: Benchmark["lookup"],
  staleAfterSeconds: number,
): OrderAudit {
  if (!needsBenchmark(a)) return a;
  const requestedUnix = Math.floor(Date.parse(a.createdAt as string) / 1000);
  const price = point?.price !== null && point?.price !== undefined && Number.isFinite(point.price) && point.price > 0 ? point.price : null;
  const pointUnix = price !== null ? (point?.pointUnix ?? null) : null;
  const f = freshness(requestedUnix, pointUnix, staleAfterSeconds);
  const benchmark: Benchmark = {
    source: "public-price-point",
    price,
    pointUnix,
    requestedUnix,
    ageSeconds: pointUnix !== null ? requestedUnix - pointUnix : null,
    freshness: f,
    lookup: price === null && lookup === "ok" ? "none" : lookup,
  };
  if (f !== "fresh" || price === null) return { ...a, benchmark };
  const { bps, verdict } = judge(true, a.side, price, a.executedVwap);
  return { ...a, benchmark, comparePrice: price, compareSource: "benchmark", slippageBps: bps, verdict };
}

export interface AuditSummary {
  orders: number;
  filled: number;
  unfilled: number;
  notional: number;
  fees: number;
  avgSlippageBps: number | null;
  worstSlippageBps: number | null;
  better: number;
  within: number;
  worse: number;
  noReference: number;
  /** Filled orders measured against a public benchmark because Gateway recorded no price. */
  benchmarked: number;
}

export function summarize(audits: OrderAudit[]): AuditSummary {
  const filled = audits.filter((a) => a.verdict !== "unfilled");
  const withBps = filled.filter((a) => a.slippageBps !== null);
  const notional = filled.reduce((s, a) => s + (a.notional ?? 0), 0);
  const weighted = withBps.reduce((s, a) => s + (a.slippageBps as number) * (a.notional ?? 0), 0);
  const wNotional = withBps.reduce((s, a) => s + (a.notional ?? 0), 0);
  return {
    orders: audits.length,
    filled: filled.length,
    unfilled: audits.length - filled.length,
    notional,
    fees: audits.reduce((s, a) => s + (a.fee ?? 0), 0),
    avgSlippageBps: wNotional > 0 ? weighted / wNotional : null,
    worstSlippageBps: withBps.length ? Math.max(...withBps.map((a) => a.slippageBps as number)) : null,
    better: audits.filter((a) => a.verdict === "better").length,
    within: audits.filter((a) => a.verdict === "within").length,
    worse: audits.filter((a) => a.verdict === "worse").length,
    noReference: audits.filter((a) => a.verdict === "no-reference").length,
    benchmarked: audits.filter((a) => a.compareSource === "benchmark").length,
  };
}
