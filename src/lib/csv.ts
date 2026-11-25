import type { OrderAudit } from "./audit";

export function csvCell(v: unknown): string {
  if (v === null || v === undefined) return "";
  let s = String(v);
  // Neutralise spreadsheet formula injection.
  if (/^[=+\-@\t\r]/.test(s) && !/^-?\d+(\.\d+)?$/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export const CSV_COLUMNS = [
  "order_id", "client_ref", "user_id", "created_at", "symbol", "side", "type", "venue", "chain", "status",
  "reference_price", "reference_kind", "compare_price", "compare_source", "benchmark_price", "benchmark_time", "benchmark_freshness", "executed_vwap", "executed_qty", "notional", "fee", "fee_bps",
  "slippage_bps", "verdict", "explorer_url", "failure_reason_raw", "failure_category_inferred",
] as const;

export function auditsToCsv(audits: OrderAudit[], header: string[] = []): string {
  const rows = audits.map((a) => [
    a.id, a.externalRefId, a.userId, a.createdAt, a.symbol, a.side, a.orderType, a.venue, a.chain, a.status,
    a.referencePrice, a.referenceKind, a.comparePrice, a.compareSource === "benchmark" ? "benchmark (public price at order time, not Gateway reference)" : a.compareSource,
    a.benchmark?.price, a.benchmark?.pointUnix ? new Date(a.benchmark.pointUnix * 1000).toISOString() : "", a.benchmark?.freshness ?? "", a.executedVwap, a.executedQty,
    a.notional?.toFixed(6), a.fee, a.feeBps?.toFixed(2), a.slippageBps?.toFixed(2), a.verdict, a.explorerUrl,
    a.failure?.raw ?? "", a.failure ? `${a.failure.category} (inferred)` : "",
  ].map(csvCell).join(","));
  return [...header.map((h) => `# ${h}`), CSV_COLUMNS.join(","), ...rows].join("\n") + "\n";
}
