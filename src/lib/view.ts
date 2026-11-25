import type { OrderAudit } from "./audit";
import { ageLabel } from "./staleness";

/** The benchmark's age at order time when the verdict rests on a benchmark, otherwise null. */
export function benchmarkAge(a: OrderAudit): string | null {
  return a.compareSource === "benchmark" && a.benchmark?.ageSeconds !== null && a.benchmark?.ageSeconds !== undefined ? ageLabel(a.benchmark.ageSeconds) : null;
}
