import type { OrganizationTransaction, OrganizationTransactionStats, StatsWindow } from "../tm/types";
import { num } from "../audit";

const WINDOW_MS: Record<StatsWindow, number> = { "24h": 86_400_000, "7d": 7 * 86_400_000, "30d": 30 * 86_400_000 };

/**
 * Mirrors the OrganizationTransactionStats shape for data that has no stats response (sample
 * fixtures). Volume and fees count orders with a fill, as the Gateway docs describe.
 */
export function computeStats(rows: OrganizationTransaction[], window: StatsWindow, now: Date): OrganizationTransactionStats {
  const end = now.getTime();
  const start = end - WINDOW_MS[window];
  const bucketMs = window === "24h" ? 3_600_000 : 86_400_000;
  const inWin = rows.filter((r) => {
    const t = Date.parse(r.created_at ?? "");
    return r.type === "order" && t >= start && t <= end;
  });
  const fill = (r: OrganizationTransaction) => (num(r.order?.executed_qty) ?? 0) * (num(r.order?.executed_vwap) ?? 0);
  const filled = inWin.filter((r) => fill(r) > 0);
  const buckets = Math.ceil(WINDOW_MS[window] / bucketMs);
  const first = Math.floor(start / bucketMs) * bucketMs + bucketMs;
  const series = Array.from({ length: buckets }, (_, i) => {
    const b0 = first + i * bucketMs - bucketMs;
    const inB = inWin.filter((r) => {
      const t = Date.parse(r.created_at ?? "");
      return t >= b0 && t < b0 + bucketMs;
    });
    return { timestamp: new Date(b0).toISOString(), volume: inB.reduce((s, r) => s + fill(r), 0).toFixed(2), orders: inB.length };
  });
  const byAsset = new Map<string, number>();
  for (const r of filled) byAsset.set(r.asset_symbol ?? "?", (byAsset.get(r.asset_symbol ?? "?") ?? 0) + fill(r));
  const lastOrder = rows.reduce<string | null>((m, r) => (!m || (r.created_at ?? "") > m ? (r.created_at ?? m) : m), null);
  return {
    window,
    volume: filled.reduce((s, r) => s + fill(r), 0).toFixed(2),
    orders: inWin.length,
    filled_orders: filled.length,
    fees: filled.reduce((s, r) => s + (num(r.order?.fee) ?? 0), 0).toFixed(4),
    trading_users: new Set(filled.map((r) => r.user_id)).size,
    last_order_at: lastOrder,
    series,
    top_assets: [...byAsset.entries()].sort((a, b) => b[1] - a[1]).slice(0, 5).map(([s, v]) => ({ asset_id: s, asset_symbol: s, volume: v.toFixed(2) })),
  };
}
