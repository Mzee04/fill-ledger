/**
 * Gateway returns `failure_reason` as free text ("Human-readable reason the order failed, such
 * as insufficient balance"). There is no machine-readable code for why an order failed, so any
 * category Fill Ledger shows is INFERRED from that text and always labeled as such.
 */
export type FailureCategory =
  | "insufficient-balance"
  | "price-protection"
  | "quote-stale"
  | "slippage-or-liquidity"
  | "signature"
  | "country-restricted"
  | "canceled"
  | "unknown";

export interface InferredFailure {
  category: FailureCategory;
  label: string;
  /** Always true: the category is a text-match guess, not a field True Markets returns. */
  inferred: true;
  matched: string | null;
  raw: string | null;
}

const RULES: { category: FailureCategory; label: string; re: RegExp }[] = [
  { category: "insufficient-balance", label: "Insufficient balance", re: /insufficient|not enough|balance too low|funds_allocated/i },
  { category: "price-protection", label: "Price protection (too far from reference)", re: /reference price|price protection|too far|price band|outside.*band|deviat/i },
  { category: "quote-stale", label: "Quote expired", re: /quote[_ ]stale|stale quote|quote expired|expired quote/i },
  { category: "slippage-or-liquidity", label: "Slippage or liquidity", re: /slippage|liquidity|no route|min(imum)? out|price impact|revert/i },
  { category: "signature", label: "Signature problem", re: /signature|stamp|unauthori[sz]ed signer/i },
  { category: "country-restricted", label: "Country restricted", re: /country[_ ]restricted|not available in your (country|region)/i },
];

export function inferFailure(reason: string | null | undefined, status?: string | null): InferredFailure {
  const raw = reason?.trim() ? reason.trim() : null;
  if (raw) {
    for (const r of RULES) {
      const m = raw.match(r.re);
      if (m) return { category: r.category, label: r.label, inferred: true, matched: m[0], raw };
    }
    return { category: "unknown", label: "Unrecognised reason", inferred: true, matched: null, raw };
  }
  if (status === "canceled") return { category: "canceled", label: "Canceled (no reason given)", inferred: true, matched: null, raw: null };
  return { category: "unknown", label: "No reason given", inferred: true, matched: null, raw: null };
}
