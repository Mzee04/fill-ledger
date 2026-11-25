import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { clientStatement, parseRange, safeParam } from "@/lib/ledger";
import { effectiveMode } from "@/lib/data/source";
import { Statement } from "@/components/Statement";
import { PrintButton } from "@/components/PrintButton";
import { CopyLink } from "@/components/CopyLink";
import { nowIso, shareLinkFor } from "@/lib/share";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Client statement" };

export default async function ClientPage({ params, searchParams }: { params: Promise<{ userId: string }>; searchParams: Promise<{ from?: string; to?: string }> }) {
  const { userId } = await params;
  const range = parseRange(await searchParams);
  const key = safeParam(userId);
  const data = key ? await clientStatement(key, range) : null;
  if (!data) notFound();
  const mode = effectiveMode();
  const qs = new URLSearchParams();
  if (range.from) qs.set("from", range.from);
  if (range.to) qs.set("to", range.to);
  const share = shareLinkFor(data.user.user_id, range);

  return (
    <>
      <p className="note no-print">
        <Link href="/clients">← Clients</Link>
      </p>
      <div className="page-head no-print">
        <form className="actions" action={`/clients/${data.user.user_id}`} aria-label="Statement period">
          <label className="note" htmlFor="from">
            From
          </label>
          <input id="from" name="from" type="date" className="search" style={{ minWidth: 0 }} defaultValue={range.from ?? ""} />
          <label className="note" htmlFor="to">
            To
          </label>
          <input id="to" name="to" type="date" className="search" style={{ minWidth: 0 }} defaultValue={range.to ?? ""} />
          <button className="btn" type="submit">
            Apply
          </button>
        </form>
        <div className="actions">
          <PrintButton />
          <a className="btn" href={`/api/export/${data.user.user_id}${qs.size ? `?${qs}` : ""}`} download>
            Download CSV
          </a>
          {share ? <CopyLink path={share} label="Copy 7-day share link" /> : <span className="note">Set STATEMENT_LINK_SECRET to share</span>}
        </div>
      </div>
      <Statement user={data.user} audits={data.audits} summary={data.summary} range={range} mode={mode} generatedAt={nowIso()} linkOrders complete={data.complete} />
    </>
  );
}
