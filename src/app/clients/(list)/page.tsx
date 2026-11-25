import type { Metadata } from "next";
import Link from "next/link";
import { clientRows } from "@/lib/ledger";
import { fmtBps, fmtDate, fmtTime, fmtUsd, shortId } from "@/lib/format";
import { Incomplete } from "@/components/Incomplete";

export const metadata: Metadata = { title: "Clients" };
export const dynamic = "force-dynamic";

export default async function ClientsPage({ searchParams }: { searchParams: Promise<{ q?: string }> }) {
  const { q = "" } = await searchParams;
  const { rows, complete } = await clientRows();
  const needle = q.trim().toLowerCase();
  const shown = needle ? rows.filter((r) => r.user.external_ref_id.toLowerCase().includes(needle) || r.user.user_id.includes(needle)) : rows;
  return (
    <>
      <div className="page-head">
        <div>
          <h1>Clients</h1>
          <p className="sub">The users your organization trades for, from GET /v1/account/organizations/{"{organization_id}"}/users.</p>
        </div>
        <form role="search" action="/clients">
          <label htmlFor="q" style={{ position: "absolute", left: -9999 }}>
            Search clients
          </label>
          <input id="q" name="q" className="search" placeholder="Client reference or user id" defaultValue={q} />
        </form>
      </div>
      <Incomplete complete={complete} what="users or transactions" />
      <section className="card flush">
        {shown.length === 0 ? (
          <div className="empty">
            <strong>{rows.length ? "No clients match" : "No clients yet"}</strong>
            {rows.length ? "Try another search." : "Create a user with POST /v1/account/organizations/{organization_id}/users and they appear here."}
          </div>
        ) : (
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th scope="col">Client reference</th>
                  <th scope="col">User id</th>
                  <th scope="col">Since</th>
                  <th scope="col" className="num">
                    Orders
                  </th>
                  <th scope="col" className="num">
                    Fills
                  </th>
                  <th scope="col" className="num">
                    Filled volume
                  </th>
                  <th scope="col" className="num">
                    Fees
                  </th>
                  <th scope="col" className="num" title="Notional-weighted slippage vs Gateway reference or fresh public benchmark; limit orders excluded">
                    Avg slippage
                  </th>
                  <th scope="col" className="num">
                    Not filled
                  </th>
                  <th scope="col">Last order</th>
                  <th scope="col">
                    <span style={{ position: "absolute", left: -9999 }}>Statement</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {shown.map((r) => (
                  <tr key={r.user.user_id}>
                    <td>
                      <Link href={`/clients/${r.user.user_id}`}>
                        <strong>{r.user.external_ref_id}</strong>
                      </Link>
                    </td>
                    <td className="mono">{shortId(r.user.user_id)}</td>
                    <td>{fmtDate(r.user.created_at)}</td>
                    <td className="num">{r.summary.orders}</td>
                    <td className="num">{r.summary.filled}</td>
                    <td className="num">{fmtUsd(r.summary.notional)}</td>
                    <td className="num">{fmtUsd(r.summary.fees, 4)}</td>
                    <td className="num">{fmtBps(r.summary.avgSlippageBps)}</td>
                    <td className="num">{r.failures ? <span className="pill bad">{r.failures}</span> : "0"}</td>
                    <td>{fmtTime(r.lastOrderAt)}</td>
                    <td>
                      <Link className="btn" href={`/clients/${r.user.user_id}`}>
                        Statement
                      </Link>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </>
  );
}
