export type Freshness = "fresh" | "stale" | "missing";

/**
 * A price point is "fresh" only if it is at or before the moment asked for and no more than
 * `staleAfterSeconds` older. The history/point endpoint documents "the most recent price at or before"
 * the requested time; a point dated after it is not trusted and counts as missing.
 */
export function freshness(requestedUnix: number, pointUnix: number | null | undefined, staleAfterSeconds: number): Freshness {
  if (pointUnix === null || pointUnix === undefined || !Number.isFinite(pointUnix) || !Number.isFinite(requestedUnix)) return "missing";
  const age = requestedUnix - pointUnix;
  if (age < 0) return "missing";
  return age > staleAfterSeconds ? "stale" : "fresh";
}

export function ageLabel(seconds: number): string {
  if (seconds < 60) return `${Math.round(seconds)}s`;
  if (seconds < 3600) return `${Math.round(seconds / 60)} min`;
  if (seconds < 86400 * 2) return `${(seconds / 3600).toFixed(1)} h`;
  return `${(seconds / 86400).toFixed(1)} days`;
}
