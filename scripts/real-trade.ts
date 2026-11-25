/**
 * REAL MONEY. Follows https://docs.truemarkets.co/gateway/quickstart in two separate steps.
 *
 * Part 1 - setup (no money moves, no order):
 *   npm run real-trade -- setup --ref demo-client-1
 *   Creates the signer key file (mode 600) if missing, creates or reuses the Gateway user for
 *   that reference, prints the user's Solana deposit address and current USDC balance, then exits.
 *
 * Part 2 - buy (places a real market order):
 *   npm run real-trade -- buy --ref demo-client-1 --symbol NVDAX --usdc 2 [--sell-back] [--wait]
 *   Asks you to type "I understand this is real money" (or pass --confirm "I understand this is real money"),
 *   checks the balance (or waits for funds with --wait), places the buy, signs the payloads with
 *   the signer key, executes, polls, and prints VWAP, reference price, fee and the explorer link.
 *
 * Read-only helpers (nothing moves):
 *   npm run real-trade -- balances --ref demo-client-1
 *   npm run real-trade -- quote --ref demo-client-1 --asset-id <listing id> --side buy --qty 1.2 --unit quote
 *
 * Part 3 - sell (places a real market sell of a base quantity you hold):
 *   npm run real-trade -- sell --ref demo-client-1 --symbol NVDAX --qty 0.01399055 [--venue defi|cefi|smart] --confirm "..."
 *
 * Buy options: --asset-id <listing id> (instead of --symbol/--chain), --venue defi|cefi|smart.
 *
 * Env: TM_KEY_FILE (org API key file) and TM_SIGNER_KEY_FILE (signer key file), both OUTSIDE the repo.
 * Nothing secret is printed.
 */
import { chmodSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { createInterface } from "node:readline/promises";
import { ApiKeyStamper } from "@turnkey/api-key-stamper";
import { generateP256KeyPair } from "@turnkey/crypto";
import { ApiError, get, mintToken, organizationId, post, sleep } from "./tm";

const PHRASE = "I understand this is real money";

function arg(name: string, fallback?: string) {
  const i = process.argv.indexOf(`--${name}`);
  return i > -1 ? process.argv[i + 1] : fallback;
}

function signerFilePath(): string {
  const f = process.env.TM_SIGNER_KEY_FILE?.trim();
  if (!f) throw new Error("Set TM_SIGNER_KEY_FILE to a path OUTSIDE this repo, e.g. ~/secrets/tm-signer-key.json");
  const abs = path.resolve(f);
  if (abs.startsWith(path.resolve(process.cwd()) + path.sep)) throw new Error("TM_SIGNER_KEY_FILE must be outside the repo");
  return abs;
}

function loadSigner(create: boolean): { signer_public_key: string; signer_private_key: string } {
  const file = signerFilePath();
  if (!existsSync(file)) {
    if (!create) throw new Error(`No signer key at ${file}. Run "setup" first.`);
    const { publicKey, privateKey } = generateP256KeyPair();
    writeFileSync(file, JSON.stringify({ signer_public_key: publicKey, signer_private_key: privateKey }), { mode: 0o600, flag: "wx" });
    chmodSync(file, 0o600);
    console.log(`✓ signer    new key written to ${file} (mode 600). Back it up; do not commit it.`);
  } else {
    console.log(`✓ signer    using existing key file ${file}`);
  }
  return JSON.parse(readFileSync(file, "utf8"));
}

async function ensureUser(ref: string, signerPublicKey: string) {
  for (let attempt = 1; ; attempt++) {
    try {
      const user = await post(`/v1/account/organizations/${organizationId}/users`, { external_ref_id: ref, signer_public_key: signerPublicKey });
      if (user.wallets?.length) return user;
    } catch (err) {
      if (!(err instanceof ApiError) || err.status !== 503 || attempt === 6) throw err;
    }
    await sleep(2000);
  }
}

function walletFor(user: { wallets: { address: string; chain_family: string }[] }, chain: string) {
  const family = chain === "solana" ? "solana" : "evm";
  const w = user.wallets.find((x) => x.chain_family === family);
  if (!w) throw new Error(`User has no ${family} wallet`);
  return w.address;
}

async function usdcAvailable(userId: string, chain: string) {
  return (await usdcByChain(userId)).get(chain) ?? 0;
}

/** Available USDC per chain for one user, from GET /v1/gateway/balances. */
async function usdcByChain(userId: string): Promise<Map<string, number>> {
  const { data } = await get("/v1/gateway/balances", { "TM-On-Behalf-Of": userId });
  const out = new Map<string, number>();
  for (const x of data as { symbol: string; chain?: string; available?: string }[]) {
    if (x.symbol !== "USDC") continue;
    out.set(x.chain ?? "cefi", (out.get(x.chain ?? "cefi") ?? 0) + Number(x.available ?? 0));
  }
  return out;
}

/** Available balance of one token for a user (for the sell check). */
async function tokenAvailable(userId: string, symbol: string, chain: string | null): Promise<number> {
  const { data } = await get("/v1/gateway/balances", { "TM-On-Behalf-Of": userId });
  return (data as { symbol: string; chain?: string; available?: string }[])
    .filter((x) => x.symbol === symbol && (!chain || x.chain === chain))
    .reduce((s, x) => s + Number(x.available ?? 0), 0);
}

const MAX_USDC = 10;

async function setup() {
  const ref = arg("ref", "demo-client-1")!;
  const chain = arg("chain", "solana")!;
  const expires = await mintToken();
  console.log(`✓ token     expires ${expires}   organization ${organizationId}`);
  const signer = loadSigner(true);
  const user = await ensureUser(ref, signer.signer_public_key);
  const address = walletFor(user, chain);
  console.log(`✓ user      ${user.user_id}   ref ${user.external_ref_id}`);
  console.log(`✓ ${chain} deposit address   ${address}`);
  console.log(`✓ USDC available on ${chain}: ${await usdcAvailable(user.user_id, chain)}`);
  console.log("Setup done. No order was placed.");
}

async function confirm(summary: string): Promise<boolean> {
  console.log(summary);
  let answer = arg("confirm");
  if (answer !== undefined) {
    console.log("⚠ --confirm was passed on the command line: no interactive prompt. This WILL move real money.");
  } else {
    const rl = createInterface({ input: process.stdin, output: process.stdout });
    answer = await rl.question(`Type "${PHRASE}" to continue: `);
    rl.close();
  }
  if (answer.trim() !== PHRASE) {
    console.log("Stopped. Nothing was sent.");
    return false;
  }
  return true;
}

interface Listing {
  id: string;
  symbol: string;
  name: string;
  chain: string | null;
  venue: string;
  issuer?: string | null;
  tradeable?: boolean;
}

async function findListing(): Promise<Listing> {
  const { data: assets } = (await get("/v1/gateway/assets")) as { data: Listing[] };
  const id = arg("asset-id");
  const symbol = arg("symbol");
  const chain = arg("chain", "solana");
  const asset = id ? assets.find((a) => a.id === id) : assets.find((a) => a.symbol === symbol && a.chain === chain && a.venue === "defi");
  if (!asset) throw new Error(id ? `No listing with id ${id}` : `No DeFi listing for ${symbol} on ${chain} in GET /v1/gateway/assets`);
  if (asset.tradeable === false) throw new Error(`${asset.symbol} is not tradeable right now`);
  console.log(`✓ asset     ${asset.symbol} (${asset.name}, ${asset.issuer ?? "no issuer"}, ${asset.venue}${asset.chain ? ` ${asset.chain}` : ""}) ${asset.id}`);
  return asset;
}

async function session(create = false) {
  const ref = arg("ref", "demo-client-1")!;
  const expires = await mintToken();
  console.log(`✓ token     expires ${expires}   organization ${organizationId}`);
  const signer = loadSigner(create);
  const user = await ensureUser(ref, signer.signer_public_key);
  const stamper = new ApiKeyStamper({ apiPublicKey: signer.signer_public_key, apiPrivateKey: signer.signer_private_key });
  const stamp = async (payload: string) => (await stamper.stamp(payload)).stampHeaderValue;
  return { ref, user, forUser: { "TM-On-Behalf-Of": user.user_id }, stamp };
}

async function balances() {
  const { forUser } = await session();
  const { data } = await get("/v1/gateway/balances", forUser);
  for (const b of data as { symbol: string; chain?: string; venue?: string; available?: string; total?: string }[]) {
    if (Number(b.total ?? 0) === 0 && Number(b.available ?? 0) === 0) continue;
    console.log(`  ${b.symbol.padEnd(8)} ${(b.venue ?? "").padEnd(5)} ${(b.chain ?? "").padEnd(10)} available ${b.available}  total ${b.total}`);
  }
}

async function quote() {
  const { forUser } = await session();
  const asset = await findListing();
  const body = { asset_id: asset.id, qty: arg("qty", "1")!, qty_unit: arg("unit", "quote")!, side: arg("side", "buy")! };
  const q = await post("/v1/gateway/quotes", body, forUser);
  console.log(`✓ quote     ${body.side} ${body.qty} ${body.qty_unit}: qty ${q.qty}  price ${q.price}  notional ${q.notional}  fee ${q.fee}`);
}

async function trade(side: "buy" | "sell") {
  const qty = side === "buy" ? arg("usdc", "2")! : arg("qty");
  if (!qty || !(Number(qty) > 0)) throw new Error(side === "buy" ? "--usdc must be positive" : "--qty (base quantity to sell) is required");
  if (side === "buy" && Number(qty) > MAX_USDC) throw new Error(`--usdc must be at most ${MAX_USDC} for this test script`);
  const venue = arg("venue");
  const sellBack = process.argv.includes("--sell-back");
  const wait = process.argv.includes("--wait");

  const { ref, user, forUser, stamp } = await session();
  const asset = await findListing();
  const extra: Record<string, string> = venue ? { venue } : {};

  // Sell cap: price the sell with the non-binding quote first and refuse anything worth more than MAX_USDC,
  // and refuse to sell more than the user holds.
  if (side === "sell") {
    const held = await tokenAvailable(user.user_id, asset.symbol, asset.chain);
    if (held < Number(qty)) throw new Error(`Only ${held} ${asset.symbol} available${asset.chain ? ` on ${asset.chain}` : ""}; asked to sell ${qty}.`);
    const q = await post("/v1/gateway/quotes", { asset_id: asset.id, qty, qty_unit: "base", side: "sell" }, forUser);
    const worth = Number(q.notional ?? NaN);
    if (!Number.isFinite(worth)) throw new Error("Could not price the sell with POST /v1/gateway/quotes; stopping.");
    if (worth > MAX_USDC) throw new Error(`This sell is worth about ${worth} USDC, over the ${MAX_USDC} USDC cap of this test script.`);
    console.log(`✓ priced    sell ${qty} ${asset.symbol} ≈ ${worth} USDC (non-binding quote)`);
  }

  const what = side === "buy" ? `a market buy of ${qty} USDC of ${asset.symbol}` : `a market sell of ${qty} ${asset.symbol}`;
  if (!(await confirm(`This places a REAL ${what}${venue ? ` (venue ${venue})` : ""} for "${ref}"${sellBack ? ", then sells it back" : ""}.`))) return;

  if (side === "buy") {
    // Check the asset's own chain first. Gateway's smart routing can also fund a buy from USDC on another
    // chain (our NVDAC buy on Base was paid from Solana USDC), so a shortfall there falls back to the total,
    // and the script says which it relied on. For an explicit --venue defi the asset's chain must hold it.
    const need = Number(qty);
    const chain = asset.chain;
    const check = async () => {
      const by = await usdcByChain(user.user_id);
      const onChain = chain ? (by.get(chain) ?? 0) : 0;
      const total = [...by.values()].reduce((a, b) => a + b, 0);
      return { by, onChain, total };
    };
    let c = await check();
    const enough = () => (chain && c.onChain >= need) || (venue !== "defi" && c.total >= need);
    if (!enough()) {
      const where = [...c.by.entries()].map(([k, v]) => `${v} on ${k}`).join(", ") || "none";
      const address = walletFor(user, chain === "solana" || !chain ? "solana" : "evm");
      if (!wait) throw new Error(`Need ${need} USDC${chain ? ` (asset is on ${chain})` : ""}; available: ${where}. Fund ${address} or add --wait.`);
      while (!enough()) {
        await sleep(10_000);
        c = await check();
      }
    }
    console.log(
      chain && c.onChain >= need
        ? `✓ funded    ${c.onChain} USDC available on ${chain}`
        : `✓ funded    ${c.total} USDC across chains (${chain ?? "CeFi"} alone has ${c.onChain}); Gateway routing will have to bridge`,
    );
  }

  const placeAndExecute = async (body: Record<string, string>) => {
    for (let attempt = 1; ; attempt++) {
      const order = await post("/v1/gateway/orders", body, forUser);
      if (!order.order_id) throw new Error(`no order created: ${JSON.stringify(order.quote?.issues)}`);
      console.log(`✓ placed    ${order.order_id}  status ${order.status}  venue ${order.venue ?? "?"}  payloads ${order.payloads?.length ?? 0}`);
      let state = order;
      if (order.payloads?.length) {
        const signatures = await Promise.all(order.payloads.map((p: { payload: string }) => stamp(p.payload)));
        try {
          state = await post(`/v1/gateway/orders/${order.order_id}/execute`, { signatures, auth_type: "api_key" }, forUser);
        } catch (err) {
          const code = err instanceof ApiError ? (err.body as { code?: string })?.code : undefined;
          if (code === "quote_stale" && attempt < 3) {
            // The order above stays "initialized" and is simply abandoned. That is safe: the docs say nothing
            // moves until execute, an order that was never executed does not appear in the order list, and
            // POST /orders/{id}/cancel only accepts resting limit / TP-SL orders (others get 422 order_not_open),
            // so there is nothing to cancel.
            console.log(`… quote went stale; order ${order.order_id} was never executed (no funds moved). Placing again.`);
            continue;
          }
          throw err;
        }
      }
      for (let i = 0; !["complete", "canceled", "failed"].includes(state.status) && i < 150; i++) {
        await sleep(2000);
        state = await get(`/v1/gateway/orders/${order.order_id}`, forUser);
      }
      const d = await get(`/v1/gateway/orders/${order.order_id}`, forUser);
      console.log(`✓ order     ${d.status}  ${d.side} ${d.executed_qty} ${d.asset_symbol ?? asset.symbol} @ vwap ${d.executed_vwap}  ref ${d.price}  fee ${d.fee}  venue ${d.venue}`);
      if (d.explorer_url) console.log(`            ${d.explorer_url}`);
      if (d.failure_reason) console.log(`            failure_reason: ${d.failure_reason}`);
      return d;
    }
  };

  if (side === "sell") {
    await placeAndExecute({ asset_id: asset.id, qty, qty_unit: "base", side: "sell", type: "market", ...extra });
  } else {
    const bought = await placeAndExecute({ asset_id: asset.id, qty, qty_unit: "quote", side: "buy", type: "market", ...extra });
    if (sellBack && Number(bought.executed_qty) > 0) {
      await placeAndExecute({ asset_id: asset.id, qty: bought.executed_qty, qty_unit: "base", side: "sell", type: "market", ...extra });
    }
  }
  console.log("Done. Next: `npm run record` to capture these real responses for the demo.");
}

const commands: Record<string, () => Promise<void>> = {
  setup,
  balances,
  quote,
  buy: () => trade("buy"),
  sell: () => trade("sell"),
};
const run = commands[process.argv[2] ?? ""];
(run ? run() : Promise.reject(new Error("Usage: real-trade setup|balances|quote|buy|sell [--ref ...]"))).catch((e) => {
  if (e instanceof ApiError) console.error(`✗ ${e.message}: ${JSON.stringify(e.body).slice(0, 400)}`);
  else console.error(`✗ ${e instanceof Error ? e.message : String(e)}`);
  process.exit(1);
});
