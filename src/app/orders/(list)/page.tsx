import type { Metadata } from "next";
import Link from "next/link";
import { orgAudits } from "@/lib/ledger";
import { Incomplete } from "@/components/Incomplete";
import { OrdersTable } from "@/components/OrdersTable";
import { summarize, type OrderAudit } from "@/lib/audit";
import { fmtBps, fmtUsd } from "@/lib/format";

export const metadata: Metadata = { title: "Execution audit" };
export const dynamic = "force-dynamic";

const FILTERS: { key: string; label: string; test: (a: OrderAudit) => boolean }[] = [
  { key: "all", label: "All", test: () => true },
  { key: "worse", label: "Worse than reference", test: (a) => a.verdict === "worse" },
  { key: "failed", label: "Failed / canceled", test: (a) => Boolean(a.failure) },
  { key: "filled", label: "Filled", test: (a) => a.verdict !== "unfilled" },
];

export default async function OrdersPage({ searchParams }: { searchParams: Promise<{ f?: string }> }) {
  const sp = await searchParams;
  const filter = FILTERS.find((f) => f.key === sp.f) ?? FILTERS[0]!;
  const { audits, complete } = await orgAudits();
  const shown = audits.filter(filter.test).sort((a, b) => (b.createdAt ?? "").localeCompare(a.createdAt ?? ""));
  const s = summarize(shown);
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Execution audit</h1>
          <p className="sub">
            Each fill compared with the reference price Gateway recorded at creation, or, when Gateway recorded none, a fresh public benchmark at order time. Positive bps means the
            client did worse. Limit orders show improvement against their own limit.
          </p>
        </div>
        <div className="actions">
          <a className="btn" href="/api/export/org" download>
            Download CSV
          </a>
        </div>
      </div>
      <nav className="tabs" aria-label="Filter orders" style={{ marginBottom: 14 }}>
        {FILTERS.map((f) => (
          <Link key={f.key} href={f.key === "all" ? "/orders" : `/orders?f=${f.key}`} aria-current={f.key === filter.key ? "true" : undefined}>
            {f.label}
          </Link>
        ))}
      </nav>
      <Incomplete complete={complete} />
      <p className="note" style={{ marginBottom: 12 }}>
        {s.orders} order{s.orders === 1 ? "" : "s"} · {fmtUsd(s.notional)} filled · {fmtUsd(s.fees, 4)} fees · price impact {fmtUsd(s.priceImpactUsd, 4)} · average{" "}
        {s.gateway.avgBps !== null ? fmtBps(s.gateway.avgBps) : "n/a"} vs Gateway reference ({s.gateway.count}) · {s.benchmark.avgBps !== null ? fmtBps(s.benchmark.avgBps) : "n/a"}{" "}
        vs public benchmark ({s.benchmark.count}){s.limitFills ? ` · ${s.limitFills} limit fill${s.limitFills === 1 ? "" : "s"} not averaged` : ""}
        {s.nonUsd ? ` · ${s.nonUsd} non-USD order${s.nonUsd === 1 ? "" : "s"} not in $ totals` : ""}
        {s.benchmarkUnavailable ? ` · ${s.benchmarkUnavailable} benchmark lookup${s.benchmarkUnavailable === 1 ? "" : "s"} failed` : ""}
      </p>
      <section className="card flush">
        <OrdersTable audits={shown} caption="Order execution audit" />
      </section>
    </>
  );
}
