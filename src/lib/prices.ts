import "server-only";
import { getPricePoint, listAssets } from "./tm/client";
import { staleAfterSeconds } from "./tm/config";
import { issuerSiblings, type IssuerListing } from "./issuers";
import { freshness, type Freshness } from "./staleness";

export interface IssuerPrice extends IssuerListing {
  price: number | null;
  pointUnix: number | null;
  ageSeconds: number | null;
  freshness: Freshness;
  /** Positive = this issuer's price was above the order's executed VWAP. */
  vsVwapBps: number | null;
  /** ok = a price came back; none = the endpoint has no price for it; unavailable = timeout or server error. */
  lookup: "ok" | "none" | "unavailable";
}

export interface IssuerComparison {
  requestedUnix: number;
  staleAfterSeconds: number;
  rows: IssuerPrice[];
  error: string | null;
  grouping: "name-heuristic" | "single";
}

export async function compareIssuers(symbol: string, atIso: string, vwap: number | null): Promise<IssuerComparison> {
  const requestedUnix = Math.floor(Date.parse(atIso) / 1000);
  const limit = staleAfterSeconds();
  try {
    const catalog = await listAssets();
    const siblings = issuerSiblings(catalog, symbol).slice(0, 8);
    const rows = await Promise.all(
      siblings.map(async (s): Promise<IssuerPrice> => {
        let lookup: IssuerPrice["lookup"] = "ok";
        const p = await getPricePoint(s.symbol, requestedUnix).catch(() => {
          lookup = "unavailable";
          return null;
        });
        if (!p && lookup === "ok") lookup = "none";
        const price = p ? Number(p.price) : null;
        const pointUnix = p ? p.timestamp : null;
        const f = freshness(requestedUnix, pointUnix, limit);
        return {
          ...s,
          price: price !== null && Number.isFinite(price) ? price : null,
          pointUnix,
          ageSeconds: pointUnix !== null ? requestedUnix - pointUnix : null,
          freshness: f,
          vsVwapBps: price && vwap ? ((price - vwap) / vwap) * 10_000 : null,
          lookup,
        };
      }),
    );
    return { requestedUnix, staleAfterSeconds: limit, rows, error: null, grouping: siblings.length > 1 ? "name-heuristic" : "single" };
  } catch (e) {
    return { requestedUnix, staleAfterSeconds: limit, rows: [], error: e instanceof Error ? e.message : "Price lookup failed", grouping: "single" };
  }
}
