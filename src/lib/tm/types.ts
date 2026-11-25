/**
 * Types for the True Markets Gateway responses Fill Ledger reads.
 * Every field name here is taken from the published specs:
 *   https://docs.truemarkets.co/openapi/gateway.yaml
 *   https://docs.truemarkets.co/openapi/account.yaml
 *   https://docs.truemarkets.co/openapi/marketdata.yaml
 * Only the fields Fill Ledger uses are listed; all are optional unless the spec marks them required.
 */

export type OrderStatus = "initialized" | "pending" | "cancel_pending" | "complete" | "canceled" | "active" | "failed";
export type TransactionStatus = "pending" | "active" | "completed" | "failed" | "canceled";
export type TransactionType = "order" | "transfer" | "ramp";
export type Venue = "defi" | "cefi";
export type StatsWindow = "24h" | "7d" | "30d";

/** OrderDetail (GET /v1/gateway/orders/{id}, and `order` inside a transaction row). */
export interface OrderDetail {
  order_id?: string;
  asset_id?: string | null;
  economic_asset_id?: string | null;
  asset_symbol?: string | null;
  base_asset?: string;
  quote_asset?: string;
  type?: "market" | "limit";
  side?: "buy" | "sell";
  /** Limit orders: the limit price. Market orders: the reference price at order creation. */
  price?: string | null;
  qty?: string;
  qty_unit?: "base" | "quote";
  executed_qty?: string;
  leaves_qty?: string;
  executed_vwap?: string;
  fee?: string;
  tx_hash?: string;
  explorer_url?: string;
  failure_reason?: string;
  venue?: Venue;
  chain?: string;
  status?: OrderStatus;
  created_at?: string;
  updated_at?: string;
  asset_type?: string;
  placed_by?: "user" | "service";
  strategy_managed?: boolean;
}

/** OrganizationTransaction (GET /v1/gateway/organizations/{organization_id}/transactions). */
export interface OrganizationTransaction {
  id?: string;
  type?: TransactionType;
  asset_flow?: "in" | "out";
  status?: TransactionStatus;
  created_at?: string;
  completed_at?: string | null;
  qty?: string;
  asset_id?: string | null;
  asset_symbol?: string;
  tx_hash?: string;
  explorer_url?: string;
  failure_reason?: string;
  order?: OrderDetail;
  user_id: string;
  external_ref_id: string;
}

export interface Pagination {
  next_cursor: string | null;
  limit: number;
}

export interface ListOrganizationTransactionsResponse {
  data?: OrganizationTransaction[];
  pagination?: Pagination;
}

/** OrganizationTransactionStats (GET .../transactions/stats?window=). */
export interface OrganizationTransactionStats {
  window: StatsWindow;
  volume: string;
  orders: number;
  filled_orders: number;
  fees: string;
  trading_users: number;
  last_order_at: string | null;
  series: { timestamp: string; volume: string; orders: number }[];
  top_assets: { asset_id: string; asset_symbol: string; volume: string }[];
}

/** OrganizationUser (GET /v1/account/organizations/{organization_id}/users). */
export interface OrganizationUser {
  user_id: string;
  external_ref_id: string;
  created_at: string;
  wallets: { address?: string; chain_family?: string }[];
}

export interface OrganizationUserPage {
  data: OrganizationUser[];
  pagination: Pagination;
}

/** AssetItem (GET /v1/gateway/assets, public). */
export interface AssetItem {
  id: string;
  economic_asset_id?: string | null;
  chain?: string | null;
  symbol: string;
  name?: string;
  venue?: Venue;
  asset_class?: "crypto" | "stock";
  issuer?: string | null;
  tradeable?: boolean;
}

/** GET /v1/defi/market/prices/history/point (public). */
export interface PricePoint {
  asset_id: string;
  symbol: string;
  /** Unix seconds of the last known price at or before the requested moment. */
  timestamp: number;
  price: string;
}
