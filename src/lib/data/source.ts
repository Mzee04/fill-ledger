import "server-only";
import { existsSync } from "node:fs";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { dataMode, hasApiKey, type DataMode } from "../tm/config";
import * as gw from "../tm/client";
import type { OrganizationTransaction, OrganizationTransactionStats, OrganizationUser, StatsWindow } from "../tm/types";
import { computeStats } from "./stats";

export interface Provenance {
  mode: DataMode;
  /** Plain-language label that every page shows in its banner. */
  label: string;
  capturedAt?: string;
}

interface Bundle {
  meta: { kind: string; label?: string; recorded_at?: string; created?: string };
  users: OrganizationUser[];
  transactions: OrganizationTransaction[];
  stats?: Partial<Record<StatsWindow, OrganizationTransactionStats>>;
}

const FIXTURE_DIR = path.join(process.cwd(), "fixtures");

async function loadBundle(kind: "sample" | "recorded"): Promise<Bundle> {
  const file = kind === "sample" ? "sample/sample-org.json" : "recorded/recorded-org.json";
  return JSON.parse(await readFile(path.join(FIXTURE_DIR, file), "utf8")) as Bundle;
}

const RECORDED_FILE = path.join(FIXTURE_DIR, "recorded/recorded-org.json");

/** live needs a key and recorded needs a captured file; otherwise the app falls back to labeled sample data. */
export function effectiveMode(): DataMode {
  const m = dataMode();
  if (m === "live" && !hasApiKey()) return "sample";
  if (m === "recorded" && !existsSync(RECORDED_FILE)) return "sample";
  return m;
}

export async function provenance(): Promise<Provenance> {
  const mode = effectiveMode();
  if (mode === "live") return { mode, label: "Live: read from True Markets Gateway with this organization's API key." };
  if (mode === "recorded") {
    const b = await loadBundle("recorded");
    return {
      mode,
      label: "Recorded: real Gateway responses captured from our own test organization. Pages read the captured file, not Gateway.",
      capturedAt: b.meta.recorded_at,
    };
  }
  const b = await loadBundle("sample");
  return { mode, label: b.meta.label ?? "Sample data — not real activity." };
}

export async function getUsers(): Promise<OrganizationUser[]> {
  const mode = effectiveMode();
  if (mode === "live") return gw.listOrgUsers();
  return (await loadBundle(mode)).users;
}

export async function getTransactions(userId?: string): Promise<OrganizationTransaction[]> {
  const mode = effectiveMode();
  const rows = mode === "live" ? await gw.listOrgTransactions({ userId }) : (await loadBundle(mode)).transactions;
  return rows.filter((r) => (r.type ?? "order") === "order" && (!userId || r.user_id === userId));
}

export async function getStats(window: StatsWindow): Promise<{ stats: OrganizationTransactionStats; source: "gateway" | "computed" }> {
  const mode = effectiveMode();
  if (mode === "live") return { stats: await gw.getOrgStats(window), source: "gateway" };
  const b = await loadBundle(mode);
  const recorded = b.stats?.[window];
  if (recorded) return { stats: recorded, source: "gateway" };
  // Sample bundles have no stats response. Compute the same shape from the fixture rows, anchored
  // to the newest row so the sample charts are not empty as the calendar moves on.
  const newest = b.transactions.reduce((m, t) => Math.max(m, Date.parse(t.created_at ?? "") || 0), 0);
  return { stats: computeStats(b.transactions, window, new Date(newest + 60_000)), source: "computed" };
}
