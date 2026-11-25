import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { nowIso, readShareToken } from "@/lib/share";
import { clientStatement, safeParam } from "@/lib/ledger";
import { effectiveMode } from "@/lib/data/source";
import { Statement } from "@/components/Statement";
import { PrintButton } from "@/components/PrintButton";
import { fmtTime } from "@/lib/format";

export const dynamic = "force-dynamic";
export const metadata: Metadata = { title: "Shared statement", robots: { index: false, follow: false } };

export default async function SharedStatement({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const raw = safeParam(token);
  const p = raw ? readShareToken(raw) : null;
  if (!p) notFound();
  const range = { from: p.from ?? null, to: p.to ?? null };
  const data = await clientStatement(p.u, range);
  if (!data) notFound();
  return (
    <>
      <div className="page-head no-print">
        <p className="note">Read-only statement shared by the organization. Link expires {fmtTime(new Date(p.exp * 1000).toISOString())}.</p>
        <PrintButton />
      </div>
      <Statement
        user={data.user}
        audits={data.audits}
        summary={data.summary}
        range={range}
        mode={effectiveMode()}
        generatedAt={nowIso()}
        linkOrders={false}
        complete={data.complete}
      />
    </>
  );
}
