import { compareIssuers } from "@/lib/prices";
import { fmtBps, fmtPrice, fmtTime } from "@/lib/format";
import { ageLabel } from "@/lib/staleness";
import { FreshnessPill } from "./Pills";

interface Props {
  symbol: string;
  createdAt: string | null;
  vwap: number | null;
  unfilled: boolean;
}

export function IssuerComparisonLoading() {
  return (
    <>
      <div className="card-head">
        <h2 id="iss-h">Same stock, other issuers, at the order&apos;s time</h2>
      </div>
      <div className="empty" role="status" aria-live="polite">
        <strong>Looking up issuer prices…</strong>Querying the public price endpoint for each issuer token.
      </div>
    </>
  );
}

export async function IssuerComparison({ symbol, createdAt, vwap, unfilled }: Props) {
  const cmp = createdAt ? await compareIssuers(symbol, createdAt, vwap) : null;
  return (
    <>
      <div className="card-head">
        <h2 id="iss-h">Same stock, other issuers, at the order&apos;s time</h2>
        <span className="note">Public price endpoint · stale after {cmp ? ageLabel(cmp.staleAfterSeconds) : "—"}</span>
      </div>
      <div style={{ padding: "8px 18px 0" }}>
        <p className="note">
          Last known price at or before {fmtTime(createdAt)} from <span className="mono">GET /v1/defi/market/prices/history/point</span>. A price older than the threshold is marked
          stale and is never shown as a live or comparable price. “vs this fill” is positive when that issuer&apos;s price was above this order&apos;s fill.
          {cmp?.grouping === "name-heuristic" ? " Issuer tokens are grouped by asset name from the public catalog, because the catalog has no shared id across issuers." : ""}
        </p>
      </div>
      {cmp?.error ? (
        <div className="callout bad" style={{ margin: 18 }} role="alert">
          Price lookup failed: {cmp.error}. The audit above does not depend on it.
        </div>
      ) : !cmp || !cmp.rows.length ? (
        <div className="empty">
          <strong>No issuer prices</strong>This asset is not in the public catalog.
        </div>
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th scope="col">Token</th>
                <th scope="col">Issuer</th>
                <th scope="col">Chains</th>
                <th scope="col" className="num">
                  Price
                </th>
                <th scope="col">Price time</th>
                <th scope="col">Freshness</th>
                <th scope="col" className="num">
                  vs this fill
                </th>
              </tr>
            </thead>
            <tbody>
              {cmp.rows.map((r) => (
                <tr key={r.symbol}>
                  <td>
                    <strong>{r.symbol}</strong>
                    {r.symbol === symbol ? <div className="note">this order</div> : null}
                  </td>
                  <td>{r.issuer ?? "—"}</td>
                  <td>{[...r.chains, ...r.venues.filter((v) => v === "cefi")].join(", ") || "—"}</td>
                  <td className="num" style={r.freshness !== "fresh" ? { color: "var(--muted)", textDecoration: r.freshness === "stale" ? "line-through" : undefined } : undefined}>
                    {fmtPrice(r.price)}
                  </td>
                  <td>{r.pointUnix ? fmtTime(new Date(r.pointUnix * 1000).toISOString()) : "—"}</td>
                  <td>
                    <FreshnessPill f={r.freshness} age={r.ageSeconds !== null ? ageLabel(r.ageSeconds) : undefined} />
                    {r.lookup === "unavailable" ? (
                      <div className="note">endpoint timed out or errored</div>
                    ) : r.lookup === "none" ? (
                      <div className="note">no price recorded</div>
                    ) : null}
                  </td>
                  <td className="num">{r.freshness === "fresh" && !unfilled ? fmtBps(r.vsVwapBps) : "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
