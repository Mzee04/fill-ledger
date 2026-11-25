import type { AuditVerdict, CompareSource } from "@/lib/audit";
import type { Freshness } from "@/lib/staleness";

const VERDICT: Record<AuditVerdict, { cls: string; text: string; short: string }> = {
  better: { cls: "good", text: "Better than reference", short: "Better" },
  within: { cls: "info", text: "At reference", short: "At ref." },
  worse: { cls: "bad", text: "Worse than reference", short: "Worse" },
  unfilled: { cls: "neutral", text: "Not filled", short: "Not filled" },
  "no-reference": { cls: "warn", text: "No comparable price", short: "No price" },
};

/**
 * `source` names what the fill was compared with, so a public benchmark is never presented as Gateway's
 * reference, and a limit order reads as price improvement against its own limit rather than execution quality.
 * `age` is the benchmark's age at order time, shown next to every benchmark-based verdict.
 */
export function VerdictPill({ v, source = null, age, compact = false }: { v: AuditVerdict; source?: CompareSource | null; age?: string | null; compact?: boolean }) {
  const x = VERDICT[v];
  if (source === "limit" && v !== "unfilled") {
    const dir = v === "better" ? "better than limit" : v === "worse" ? "worse than limit" : "at limit";
    return (
      <span className="pill outline neutral" title={`Limit order: ${dir}. Price improvement against the client's own limit, not execution quality; left out of averages.`}>
        {compact ? "vs limit" : `vs limit (price improvement): ${dir}`}
      </span>
    );
  }
  const benchmark = source === "benchmark";
  const full = benchmark ? `${x.text.replace("reference", "benchmark")}${age ? ` · price ${age} before order` : ""}` : x.text;
  return (
    <span className={`pill ${x.cls}`} title={full}>
      {compact ? (benchmark ? `${x.short.replace("ref.", "bench.")}${age ? ` · ${age}` : ""}` : x.short) : full}
    </span>
  );
}

export function StatusPill({ s }: { s: string }) {
  const cls = s === "completed" || s === "complete" ? "good" : s === "failed" ? "bad" : s === "canceled" ? "neutral" : "info";
  return <span className={`pill ${cls}`}>{s}</span>;
}

export function FreshnessPill({ f, age }: { f: Freshness; age?: string }) {
  if (f === "fresh") return <span className="pill good">Fresh at order time{age ? ` · price ${age} before order` : ""}</span>;
  if (f === "stale") return <span className="pill warn">Stale{age ? ` · last price ${age} earlier` : ""}</span>;
  return <span className="pill neutral">No usable price</span>;
}

export function InferredPill() {
  return (
    <span className="pill outline warn" title="Category guessed from the failure_reason text. True Markets returns free text, not a code.">
      inferred
    </span>
  );
}
