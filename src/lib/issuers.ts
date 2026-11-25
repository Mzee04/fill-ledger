import type { AssetItem } from "./tm/types";

/** Normalises an asset name so issuer variants group together, e.g. "NVIDIA (Ondo Tokenized)" -> "nvidia". */
export function underlyingKey(name: string | undefined | null): string {
  return (name ?? "")
    .toLowerCase()
    .replace(/\(.*?\)/g, " ")
    .replace(/\b(tokenized|tokenised|xstocks?)\b/g, " ")
    .replace(/[^a-z0-9]+/g, " ")
    .trim();
}

export interface IssuerListing {
  symbol: string;
  issuer: string | null;
  chains: string[];
  venues: string[];
}

/**
 * Finds every issuer's token for the same underlying stock, using the public asset catalog.
 * The catalog has no shared "underlying" id across issuers (economic_asset_id differs per issuer),
 * so this groups by asset name. It is a heuristic and the UI says so.
 */
export function issuerSiblings(catalog: AssetItem[], symbol: string): IssuerListing[] {
  const own = catalog.find((a) => a.symbol === symbol);
  if (!own) return [{ symbol, issuer: null, chains: [], venues: [] }];
  if (own.asset_class !== "stock") return [{ symbol, issuer: own.issuer ?? null, chains: own.chain ? [own.chain] : [], venues: own.venue ? [own.venue] : [] }];
  const key = underlyingKey(own.name);
  const bySymbol = new Map<string, IssuerListing>();
  for (const a of catalog) {
    if (a.asset_class !== "stock" || underlyingKey(a.name) !== key || a.tradeable === false) continue;
    const l = bySymbol.get(a.symbol) ?? { symbol: a.symbol, issuer: a.issuer ?? null, chains: [], venues: [] };
    if (a.chain && !l.chains.includes(a.chain)) l.chains.push(a.chain);
    if (a.venue && !l.venues.includes(a.venue)) l.venues.push(a.venue);
    bySymbol.set(a.symbol, l);
  }
  return [...bySymbol.values()].sort((a, b) => (a.symbol === symbol ? -1 : b.symbol === symbol ? 1 : a.symbol.localeCompare(b.symbol)));
}
