import type { OrderAudit } from "./audit";

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

/**
 * One "# ..." metadata line. Line breaks and other control characters are replaced with spaces so a
 * client reference can never start a new CSV row, and the text after "# " cannot begin a formula.
 */
export function csvComment(text: string): string {
  let s = String(text).replace(/[\u0000-\u001f\u007f\u2028\u2029]+/g, " ").trim();
  if (/^[=+\-@]/.test(s)) s = `'${s}`;
  return `# ${s}`;
}

export const CSV_COLUMNS = [
  "order_id", "client_ref", "user_id", "created_at", "symbol", "side", "type", "venue", "chain", "status",
  "reference_price", "reference_kind", "compare_price", "compare_source", "benchmark_price", "benchmark_time", "benchmark_age_seconds", "benchmark_freshness", "executed_vwap", "executed_qty",
  "quote_asset", "notional", "fee", "fee_bps", "slippage_bps", "price_impact", "verdict", "explorer_url", "failure_reason_raw", "failure_category_inferred",
] as const;

const SOURCE_TEXT: Record<string, string> = {
  gateway: "gateway reference",
  benchmark: "benchmark (public price at order time, not Gateway reference)",
  limit: "limit (price improvement, not execution quality)",
};

/**
 * CSV of order audits. `header` lines become "# ..." comments above the column row; pass meta=false for a
 * plain CSV (columns and rows only) that any parser reads without skipping comments.
 */
export function auditsToCsv(audits: OrderAudit[], header: string[] = [], opts: { meta?: boolean } = {}): string {
  const rows = audits.map((a) =>
    [
      a.id, a.externalRefId, a.userId, a.createdAt, a.symbol, a.side, a.orderType, a.venue, a.chain, a.status,
      a.referencePrice, a.referenceKind, a.comparePrice, a.compareSource ? SOURCE_TEXT[a.compareSource] : "",
      a.benchmark?.price, a.benchmark?.pointUnix ? new Date(a.benchmark.pointUnix * 1000).toISOString() : "", a.benchmark?.ageSeconds ?? "", a.benchmark?.freshness ?? "",
      a.executedVwap, a.executedQty, a.quoteAsset, a.notional?.toFixed(6), a.fee, a.feeBps?.toFixed(2), a.slippageBps?.toFixed(2), a.priceImpact?.toFixed(6), a.verdict, a.explorerUrl,
      a.failure?.raw ?? "", a.failure ? `${a.failure.category} (inferred)` : "",
    ]
      .map(csvCell)
      .join(","),
  );
  const meta = opts.meta === false ? [] : header.map(csvComment);
  return [...meta, CSV_COLUMNS.join(","), ...rows].join("\n") + "\n";
}
