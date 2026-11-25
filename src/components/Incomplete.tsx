/** Shown whenever Gateway pagination hit the safety cap, so no total silently drops rows. */
export function Incomplete({ complete, what = "transactions" }: { complete: boolean; what?: string }) {
  if (complete) return null;
  return (
    <div className="callout warn" role="status" style={{ marginBottom: 14 }}>
      <strong>Partial data.</strong> Gateway returned more {what} than Fill Ledger reads in one go (safety cap: 500 pages of 100). Totals and counts below leave out the oldest
      rows. Narrow the period or export per client.
    </div>
  );
}
