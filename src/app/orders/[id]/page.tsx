import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { orderById } from "@/lib/ledger";
import { Suspense } from "react";
import { IssuerComparison, IssuerComparisonLoading } from "@/components/IssuerComparison";
import { effectiveMode } from "@/lib/data/source";
import { fmtBps, fmtNum, fmtPrice, fmtQuote, fmtTime, shortId } from "@/lib/format";
import { benchmarkAge } from "@/lib/view";
import { safeParam } from "@/lib/ledger";
import { InferredPill, StatusPill, VerdictPill } from "@/components/Pills";
import { WITHIN_BAND_BPS, type OrderAudit } from "@/lib/audit";
import { FreshnessPill } from "@/components/Pills";
import { ageLabel } from "@/lib/staleness";

function BenchmarkBox({ a }: { a: OrderAudit }) {
  const b = a.benchmark!;
  return (
    <div className={`callout ${b.freshness === "fresh" ? "info" : "warn"}`} style={{ marginBottom: 14 }}>
      <p style={{ margin: 0 }}>
        <strong>Benchmark: public price at order time, not Gateway reference.</strong> Gateway recorded no reference price for this order (<span className="mono">order.price</span>{" "}
        is null), so Fill Ledger looked up <span className="mono">GET /v1/defi/market/prices/history/point</span> for {a.symbol} at {fmtTime(a.createdAt)}.
      </p>
      <dl className="facts" style={{ marginTop: 8 }}>
        <dt>Benchmark price</dt>
        <dd>
          {b.price !== null ? b.freshness === "fresh" ? fmtPrice(b.price) : <s>{fmtPrice(b.price)}</s> : "n/a"}{" "}
          <FreshnessPill f={b.freshness} age={b.ageSeconds !== null ? ageLabel(b.ageSeconds) : undefined} />
        </dd>
        <dt>Price time</dt>
        <dd>{b.pointUnix !== null ? fmtTime(new Date(b.pointUnix * 1000).toISOString()) : "—"}</dd>
        <dt>Used for slippage</dt>
        <dd>
          {b.freshness === "fresh"
            ? "Yes"
            : b.ageSeconds !== null && b.ageSeconds < 0
              ? "No: the returned price is dated after the order, so it is not trusted"
              : b.lookup === "unavailable"
                ? "No: the price endpoint timed out or errored"
                : b.price === null
                  ? "No: the endpoint has no price for this asset at that time"
                  : "No: the last price is older than the staleness threshold, so it is not a fair comparison"}
        </dd>
      </dl>
    </div>
  );
}

function against(a: OrderAudit): string {
  return a.compareSource === "benchmark" ? "benchmark price" : a.compareSource === "limit" ? "limit price" : "reference price";
}

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Order audit" };

export default async function OrderPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const key = safeParam(id);
  const found = key ? await orderById(key) : null;
  if (!found) notFound();
  const { row, audit: a } = found;
  const sample = effectiveMode() === "sample";

  return (
    <>
      <p className="note no-print">
        <Link href="/orders">← Execution audit</Link> · <Link href={`/clients/${a.userId}`}>{a.externalRefId}</Link>
      </p>
      <div className="page-head">
        <div>
          <h1>
            {a.side ? `${a.side[0]!.toUpperCase()}${a.side.slice(1)} ` : ""}
            {a.symbol}
          </h1>
          <p className="sub">
            Order <span className="mono">{a.id}</span> · {fmtTime(a.createdAt)}
          </p>
        </div>
        <div className="actions">
          <StatusPill s={a.status} />
          {a.failure ? null : <VerdictPill v={a.verdict} source={a.compareSource} age={benchmarkAge(a)} />}
        </div>
      </div>

      <div className="grid two">
        <section className="card" aria-labelledby="ex-h">
          <h2 id="ex-h">Execution check</h2>
          <div className="grid kpis" style={{ marginBottom: 16 }}>
            <div>
              <div className="note">{a.referenceKind === "limit" ? "Limit price" : "Gateway reference price"}</div>
              <div className="bignum">{a.referencePrice !== null ? fmtPrice(a.referencePrice) : "n/a"}</div>
              {a.referencePrice === null ? <div className="note">Gateway returned price: null</div> : null}
            </div>
            <div>
              <div className="note">Executed VWAP</div>
              <div className="bignum">{a.verdict === "unfilled" ? "—" : fmtPrice(a.executedVwap)}</div>
            </div>
            <div>
              <div className="note">
                {a.compareSource === "benchmark" ? "Versus benchmark" : a.compareSource === "limit" ? "Versus limit (price improvement)" : "Versus reference"}
              </div>
              <div
                className="bignum"
                style={{
                  color: a.slippageBps === null ? undefined : a.slippageBps > WITHIN_BAND_BPS ? "var(--bad)" : a.slippageBps < -WITHIN_BAND_BPS ? "var(--good)" : undefined,
                }}
              >
                {a.slippageBps !== null ? fmtBps(a.slippageBps) : a.verdict === "unfilled" ? "—" : "n/a"}
              </div>
            </div>
          </div>
          {a.benchmark ? <BenchmarkBox a={a} /> : null}
          <dl className="facts">
            <dt>Client</dt>
            <dd>
              <Link href={`/clients/${a.userId}`}>{a.externalRefId}</Link> <span className="note mono">{shortId(a.userId)}</span>
            </dd>
            <dt>Order type</dt>
            <dd>
              {a.orderType ?? "—"} · placed by {a.placedBy ?? "—"}
            </dd>
            <dt>Venue / chain</dt>
            <dd>
              {a.venue ?? "—"}
              {a.chain ? ` · ${a.chain}` : ""}
            </dd>
            <dt>Executed quantity</dt>
            <dd>{fmtNum(a.executedQty, 8)}</dd>
            <dt>Notional</dt>
            <dd>{fmtQuote(a.notional, a.quoteAsset)}</dd>
            <dt>Fee</dt>
            <dd>
              {a.fee !== null ? `${fmtNum(a.fee, 6)} ${a.quoteAsset ?? ""}` : "—"}
              {a.feeBps !== null ? ` (${a.feeBps.toFixed(1)} bps of notional)` : ""}
            </dd>
            <dt>On-chain record</dt>
            <dd>
              {a.explorerUrl ? (
                <a href={a.explorerUrl} target="_blank" rel="noopener noreferrer">
                  Open in block explorer ↗
                </a>
              ) : sample ? (
                "Sample order: no on-chain record exists"
              ) : (
                "No explorer link (CeFi order or not yet acknowledged)"
              )}
              {a.txHash ? <div className="mono note">{a.txHash}</div> : null}
            </dd>
            <dt>Finished</dt>
            <dd>{fmtTime(a.completedAt)}</dd>
          </dl>
          <p className="note" style={{ marginTop: 14 }}>
            How this is worked out: Gateway records <span className="mono">price</span> as the reference price at creation for market orders (the limit price for limit orders) and{" "}
            <span className="mono">executed_vwap</span> across all fills. Slippage = (VWAP − reference) ÷ reference × 10,000, sign-flipped for sells so that positive always means
            worse for the client. ±{WITHIN_BAND_BPS} bps counts as “at reference”. Limit orders are compared with their own limit (price improvement) and kept out of averages. When
            Gateway&apos;s <span className="mono">price</span> is null (the docs: “Null when no price was recorded”), a fresh public benchmark is used instead and labeled as such;
            a stale one is shown but never compared.
          </p>
        </section>

        <section className="card" aria-labelledby="fail-h">
          {a.failure ? (
            <>
              <h2 id="fail-h">
                Why it did not fill <InferredPill />
              </h2>
              <p>
                <strong>{a.failure.label}</strong>
              </p>
              <dl className="facts">
                <dt>failure_reason</dt>
                <dd className="mono">{a.failure.raw ?? "(empty)"}</dd>
                <dt>Matched text</dt>
                <dd>{a.failure.matched ?? "—"}</dd>
              </dl>
              <p className="note" style={{ marginTop: 10 }}>
                True Markets returns a human-readable reason, not a code. Fill Ledger matches the text against known phrases, so this category is a guess. The raw text above is
                what Gateway sent.
              </p>
            </>
          ) : (
            <>
              <h2 id="fail-h">Result</h2>
              <p>
                <VerdictPill v={a.verdict} source={a.compareSource} age={benchmarkAge(a)} />
              </p>
              {a.status === "canceled" ? (
                <p>Canceled before it filled.</p>
              ) : a.slippageBps !== null && a.priceImpact !== null ? (
                <>
                  <p style={{ fontSize: 15 }}>
                    {Math.abs(a.slippageBps) <= WITHIN_BAND_BPS
                      ? `Filled at the ${against(a)}, within the ±${WITHIN_BAND_BPS} bps band.`
                      : `The client ${a.side === "sell" ? "received" : "paid"} ${fmtQuote(Math.abs(a.priceImpact), a.quoteAsset, 4)} ${a.priceImpact > 0 === (a.side === "sell") ? "less" : "more"} than at the ${against(a)}.`}
                  </p>
                  <dl className="facts">
                    <dt>{a.compareSource === "limit" ? "Price improvement" : "Price impact"}</dt>
                    <dd>{fmtQuote(a.priceImpact, a.quoteAsset, 4)}</dd>
                    <dt>Fee</dt>
                    <dd>{a.fee !== null ? fmtQuote(a.fee, a.quoteAsset, 4) : "—"}</dd>
                    <dt>All-in cost</dt>
                    <dd>
                      <strong>{fmtQuote(a.priceImpact + (a.fee ?? 0), a.quoteAsset, 4)}</strong>
                      <div className="note">{fmtBps(a.slippageBps + (a.feeBps ?? 0))} of notional</div>
                    </dd>
                  </dl>
                  <p className="note" style={{ marginTop: 10 }}>
                    Price impact = (VWAP − {a.compareSource === "limit" ? "limit" : a.compareSource === "benchmark" ? "benchmark" : "reference"}) × executed quantity, sign-flipped
                    for sells. Positive costs the client, negative is a saving. Amounts are in the order&apos;s quote asset ({a.quoteAsset ?? "unknown"}).
                    {a.compareSource === "limit" ? " This is a limit order, so it shows improvement against the client's own limit and is left out of averages." : ""}
                  </p>
                </>
              ) : (
                <>
                  <p style={{ fontSize: 15 }}>
                    {a.referencePrice === null ? "Gateway recorded no reference price for this order" : "No reference price on this order"}
                    {a.benchmark && a.benchmark.freshness !== "fresh" ? ", and the public benchmark at order time was not fresh" : ""}, so slippage reads n/a. Nothing is estimated.
                  </p>
                  <dl className="facts">
                    <dt>What is known</dt>
                    <dd>
                      {fmtNum(a.executedQty, 8)} {a.symbol} for {fmtQuote(a.notional, a.quoteAsset, 2)} at {fmtPrice(a.executedVwap)}
                    </dd>
                    <dt>Fee</dt>
                    <dd>
                      {a.fee !== null ? fmtQuote(a.fee, a.quoteAsset, 4) : "—"}
                      {a.feeBps !== null ? ` (${a.feeBps.toFixed(1)} bps of notional)` : ""}
                    </dd>
                  </dl>
                  <p className="note" style={{ marginTop: 10 }}>
                    The table below compares this fill with other issuers&apos; tokens of the same stock at the same time. Those are different tokens, so they are context, not a
                    reference.
                  </p>
                </>
              )}
            </>
          )}
        </section>
      </div>

      <section className="card flush" style={{ marginTop: 16 }} aria-labelledby="iss-h">
        <Suspense fallback={<IssuerComparisonLoading />}>
          <IssuerComparison symbol={a.symbol} createdAt={a.createdAt} vwap={a.executedVwap} unfilled={a.verdict === "unfilled"} />
        </Suspense>
      </section>

      <details className="card" style={{ marginTop: 16 }}>
        <summary>What Gateway returned for this order</summary>
        <p className="note" style={{ marginTop: 8 }}>
          The transaction row from <span className="mono">GET /v1/gateway/organizations/{"{organization_id}"}/transactions</span>
          {sample ? " (sample fixture)" : ""}.
        </p>
        <pre className="raw">{JSON.stringify(row, null, 2)}</pre>
      </details>
    </>
  );
}
