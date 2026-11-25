import type { AuditVerdict } from "@/lib/audit";
import type { Freshness } from "@/lib/staleness";

const VERDICT: Record<AuditVerdict, { cls: string; text: string; short: string }> = {
  better: { cls: "good", text: "Better than reference", short: "Better" },
  within: { cls: "info", text: "At reference", short: "At ref." },
  worse: { cls: "bad", text: "Worse than reference", short: "Worse" },
  unfilled: { cls: "neutral", text: "Not filled", short: "Not filled" },
  "no-reference": { cls: "warn", text: "No comparable price", short: "No price" },
};

/** `benchmark` swaps "reference" for "benchmark" so a public benchmark is never presented as Gateway's reference. */
export function VerdictPill({ v, benchmark = false, compact = false }: { v: AuditVerdict; benchmark?: boolean; compact?: boolean }) {
  const x = VERDICT[v];
  const full = benchmark ? x.text.replace("reference", "benchmark") : x.text;
  return (
    <span className={`pill ${x.cls}`} title={full}>
      {compact ? x.short : full}
    </span>
  );
}

export function StatusPill({ s }: { s: string }) {
  const cls = s === "completed" || s === "complete" ? "good" : s === "failed" ? "bad" : s === "canceled" ? "neutral" : "info";
  return <span className={`pill ${cls}`}>{s}</span>;
}

export function FreshnessPill({ f, age }: { f: Freshness; age?: string }) {
  if (f === "fresh") return <span className="pill good">Fresh at order time</span>;
  if (f === "stale") return <span className="pill warn">Stale{age ? ` · last price ${age} earlier` : ""}</span>;
  return <span className="pill neutral">No price</span>;
}

export function InferredPill() {
  return (
    <span className="pill outline warn" title="Category guessed from the failure_reason text. True Markets returns free text, not a code.">
      inferred
    </span>
  );
}
