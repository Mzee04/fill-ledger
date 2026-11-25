import type { OrganizationTransaction } from "./tm/types";
import { inferFailure, type InferredFailure } from "./failures";
import { freshness, type Freshness } from "./staleness";

export type AuditVerdict = "better" | "within" | "worse" | "unfilled" | "no-reference";

/**
 * What an order's fill is measured against:
 * - gateway: Gateway's order.price on a market order (the reference price at creation);
 * - benchmark: the public price at order time, used only when Gateway's price is null and it is fresh;
 * - limit: the limit price of a limit order. That is price improvement against the client's own limit,
 *   not execution quality, so it is labeled separately and kept out of every aggregate.
 */
export type CompareSource = "gateway" | "benchmark" | "limit";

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
  /** The price slippage is measured against (see CompareSource). */
  comparePrice: number | null;
  compareSource: CompareSource | null;
  /** Public price at order time, looked up only when Gateway's price is null. */
  benchmark: Benchmark | null;
  assetId: string | null;
  economicAssetId: string | null;
  executedVwap: number | null;
  executedQty: number | null;
  /** executed_qty × executed_vwap, in the quote asset. */
  notional: number | null;
  fee: number | null;
  feeBps: number | null;
  quoteAsset: string | null;
  /** True when the quote asset is a USD stablecoin, so amounts can be shown in $ and summed with others. */
  usdQuote: boolean;
  /** Signed so that a positive number always means the client did worse than the compared price. */
  slippageBps: number | null;
  /**
   * The same comparison in quote-asset units: (vwap − compared price) × executed qty, sign-flipped for sells.
   * Positive = the client paid more (buy) or received less (sell) than at the compared price.
   */
  priceImpact: number | null;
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

/** Quote assets treated as US dollars. Anything else is shown in its own units and left out of $ totals. */
export const USD_QUOTES = new Set(["USDC", "USDT", "PYUSD", "USD", "USDG", "USDS", "DAI"]);

export function isUsdQuote(q: string | null | undefined): boolean {
  return q === null || q === undefined ? true : USD_QUOTES.has(q.toUpperCase());
}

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

/** Quote-asset amount the client lost (+) or saved (−) against the compared price. */
export function priceImpact(side: "buy" | "sell", reference: number, vwap: number, qty: number): number {
  const raw = (vwap - reference) * qty;
  return side === "buy" ? raw : -raw;
}

function judge(
  filled: boolean,
  side: "buy" | "sell" | null,
  ref: number | null,
  vwap: number | null,
  qty: number | null,
): { bps: number | null; impact: number | null; verdict: AuditVerdict } {
  if (!filled) return { bps: null, impact: null, verdict: "unfilled" };
  if (ref === null || !side || vwap === null || qty === null) return { bps: null, impact: null, verdict: "no-reference" };
  const bps = slippageBps(side, ref, vwap);
  return { bps, impact: priceImpact(side, ref, vwap, qty), verdict: bps < -WITHIN_BAND_BPS ? "better" : bps > WITHIN_BAND_BPS ? "worse" : "within" };
}

export function auditTransaction(t: OrganizationTransaction): OrderAudit {
  const o = t.order ?? {};
  const side = o.side ?? null;
  const rawRef = num(o.price);
  const ref = rawRef !== null && rawRef > 0 ? rawRef : null;
  const vwap = num(o.executed_vwap);
  const qty = num(o.executed_qty);
  const fee = num(o.fee);
  const filled = (qty ?? 0) > 0 && vwap !== null && vwap > 0;
  const notional = filled ? (qty as number) * (vwap as number) : null;
  const isLimit = o.type === "limit";
  const { bps, impact, verdict } = judge(filled, side, ref, vwap, qty);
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
    referenceKind: ref === null ? null : isLimit ? "limit" : "reference",
    comparePrice: ref,
    compareSource: ref === null ? null : isLimit ? "limit" : "gateway",
    benchmark: null,
    assetId: o.asset_id ?? t.asset_id ?? null,
    economicAssetId: o.economic_asset_id ?? null,
    executedVwap: vwap,
    executedQty: qty,
    notional,
    fee,
    feeBps: fee !== null && notional ? (fee / notional) * 10_000 : null,
    quoteAsset: o.quote_asset ?? null,
    usdQuote: isUsdQuote(o.quote_asset),
    slippageBps: bps,
    priceImpact: impact,
    verdict,
    explorerUrl: o.explorer_url ?? t.explorer_url ?? null,
    txHash: o.tx_hash ?? t.tx_hash ?? null,
    failure: isFailed || failureText ? inferFailure(failureText, t.status ?? o.status) : null,
    placedBy: o.placed_by ?? null,
  };
}

/** True when Gateway recorded no price for a filled order, so a public benchmark should be looked up. */
export function needsBenchmark(a: OrderAudit): boolean {
  return a.compareSource === null && a.verdict === "no-reference" && a.createdAt !== null;
}

/**
 * Attaches the public price at order time. It is used for slippage only when it is fresh (within
 * staleAfterSeconds before the order); a stale, future-dated or missing point is shown but never compared.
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
  const { bps, impact, verdict } = judge(true, a.side, price, a.executedVwap, a.executedQty);
  return { ...a, benchmark, comparePrice: price, compareSource: "benchmark", slippageBps: bps, priceImpact: impact, verdict };
}

export interface SlippageGroup {
  /** Filled orders in this group. */
  count: number;
  /** Notional-weighted average slippage in bps (USD-quoted fills only). */
  avgBps: number | null;
  worstBps: number | null;
  /** Sum of price impact in USD (USD-quoted fills only). */
  impactUsd: number;
}

export interface AuditSummary {
  orders: number;
  filled: number;
  unfilled: number;
  /** USD-quoted filled notional. */
  notional: number;
  /** USD-quoted fees. */
  fees: number;
  /** Filled or fee-bearing orders quoted in something other than a USD stablecoin, left out of $ totals. */
  nonUsd: number;
  /** Gateway reference and fresh benchmark fills together (limit orders excluded). */
  avgSlippageBps: number | null;
  worstSlippageBps: number | null;
  priceImpactUsd: number;
  gateway: SlippageGroup;
  benchmark: SlippageGroup;
  better: number;
  within: number;
  worse: number;
  noReference: number;
  /** Filled orders measured against a public benchmark because Gateway recorded no price. */
  benchmarked: number;
  /** Benchmarks that could not be looked up (timeout or server error). */
  benchmarkUnavailable: number;
  /** Filled limit orders: shown as price improvement vs the limit, excluded from the figures above. */
  limitFills: number;
}

function group(rows: OrderAudit[]): SlippageGroup {
  const usd = rows.filter((a) => a.usdQuote && a.slippageBps !== null);
  const w = usd.reduce((s, a) => s + (a.notional ?? 0), 0);
  return {
    count: rows.length,
    avgBps: w > 0 ? usd.reduce((s, a) => s + (a.slippageBps as number) * (a.notional ?? 0), 0) / w : null,
    worstBps: usd.length ? Math.max(...usd.map((a) => a.slippageBps as number)) : null,
    impactUsd: usd.reduce((s, a) => s + (a.priceImpact ?? 0), 0),
  };
}

export function summarize(audits: OrderAudit[]): AuditSummary {
  const filled = audits.filter((a) => a.verdict !== "unfilled");
  const judged = filled.filter((a) => a.compareSource === "gateway" || a.compareSource === "benchmark");
  const all = group(judged);
  const usd = audits.filter((a) => a.usdQuote);
  return {
    orders: audits.length,
    filled: filled.length,
    unfilled: audits.length - filled.length,
    notional: usd.reduce((s, a) => s + (a.notional ?? 0), 0),
    fees: usd.reduce((s, a) => s + (a.fee ?? 0), 0),
    nonUsd: audits.filter((a) => !a.usdQuote && ((a.notional ?? 0) > 0 || (a.fee ?? 0) > 0)).length,
    avgSlippageBps: all.avgBps,
    worstSlippageBps: all.worstBps,
    priceImpactUsd: all.impactUsd,
    gateway: group(judged.filter((a) => a.compareSource === "gateway")),
    benchmark: group(judged.filter((a) => a.compareSource === "benchmark")),
    better: judged.filter((a) => a.verdict === "better").length,
    within: judged.filter((a) => a.verdict === "within").length,
    worse: judged.filter((a) => a.verdict === "worse").length,
    noReference: filled.filter((a) => a.verdict === "no-reference").length,
    benchmarked: judged.filter((a) => a.compareSource === "benchmark").length,
    benchmarkUnavailable: audits.filter((a) => a.benchmark?.lookup === "unavailable").length,
    limitFills: filled.filter((a) => a.compareSource === "limit").length,
  };
}
