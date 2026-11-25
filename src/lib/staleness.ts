export type Freshness = "fresh" | "stale" | "missing";

/**
 * A price point is "fresh" only if the last known price is within `staleAfterSeconds` of the
 * moment asked for. The history/point endpoint returns "the most recent price at or before" the
 * requested time, so an old point means that issuer's feed had no newer price.
 */
export function freshness(requestedUnix: number, pointUnix: number | null | undefined, staleAfterSeconds: number): Freshness {
  if (pointUnix === null || pointUnix === undefined || !Number.isFinite(pointUnix)) return "missing";
  return requestedUnix - pointUnix > staleAfterSeconds ? "stale" : "fresh";
}

export function ageLabel(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86400 * 2) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86400).toFixed(1)} days`;
}
