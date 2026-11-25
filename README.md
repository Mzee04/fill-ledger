# Fill Ledger

**Client execution statements and a slippage / execution audit for fintechs on True Markets Gateway.**

Live demo (recorded mode, 4 real orders from our own test organization): https://fill-ledger.onrender.com
· How it works: https://fill-ledger.onrender.com/verify
(Render free tier: the first request after a quiet period can take about a minute to wake up.)

The True Markets Call for Builders promises "a best execution report you can share with your clients".
The Gateway API returns the raw facts for every order: the reference price at creation, the fill VWAP,
the fee, the venue and chain, and an explorer link. It has no report endpoint, so a fintech serving
many users has no statement it can hand a client and no audit across all of its users.

Fill Ledger is a read-only console that turns those fields into:

- **Organization overview**: volume, orders, fees, active clients and an execution-quality summary,
  all for the same 24h / 7d / 30d window.
- **Execution audit**: every order across every client, with slippage against the reference price,
  fee in bps, and a filter for failed or worse-than-reference fills. CSV export.
- **Order audit page**: the maths shown step by step, the cost in dollars, the raw Gateway row,
  and a cross-issuer check of the same stock from other issuers at the order's time, with
  **staleness flags** (a stale issuer price is struck through and never compared).
- **Failure reasons, labeled as inferred**: Gateway returns free text, so Fill Ledger matches it
  to a category and always shows the raw text next to it with an "inferred" tag.
- **Per-client statement**: date range, print / save as PDF (A4 print styles), CSV, and a signed
  7-day read-only share link.

It never signs, places or cancels a trade. The web app has no signer key.

## How it uses Gateway

Base URL `https://api.truemarkets.co`. All calls are made on the server.

| Call | Used for | Auth |
| --- | --- | --- |
| `POST /v1/auth/api-key/token` | Organization token: ES256 signature of `{key_id}.{timestamp}`, cached until 5 min before `expires_in` (a date-time for organization keys; a number is read as seconds). One mint at a time; a 401 drops the token and retries once | API key |
| `GET /v1/gateway/organizations/{organization_id}/transactions?type=order` | Every client's orders with the full `order` object (`price`, `executed_vwap`, `fee`, `venue`, `chain`, `explorer_url`, `failure_reason`), paged by `next_cursor` until it runs out (safety cap 500 pages; if hit, every page shows a "Partial data" banner and the CSV says PARTIAL). The order page asks for one row with the `id` filter | Organization token |
| `GET /v1/gateway/organizations/{organization_id}/transactions/stats?window=24h\|7d\|30d` | Overview KPIs and the volume chart | Organization token |
| `GET /v1/account/organizations/{organization_id}/users` | Client list (`user_id`, `external_ref_id`, wallets), paged the same way | Organization token |
| `GET /v1/gateway/assets` | Public catalog, used to find the same stock from other issuers | None |
| `GET /v1/defi/market/prices/history/point?symbol=&timestamp=` | Last known price per issuer token at the order's time, for the staleness check | None |

The organization id comes from the token's `tm.organization_id` claim. Field meanings follow the
Gateway OpenAPI reference: for market orders `price` is "the reference price at order creation",
for limit orders it is the limit price.

Slippage (bps) = (`executed_vwap` − `price`) ÷ `price` × 10,000, sign-flipped for sells, so positive
always means worse for the client. ±5 bps counts as "at reference".

**When Gateway's `price` is null** (documented: "Null when no price was recorded"), Fill Ledger looks up a
**benchmark: the public price at order time, not a Gateway reference**, from
`GET /v1/defi/market/prices/history/point?asset_id={economic_asset_id}&timestamp={created_at}` (documented as
"the most recent price at or before this moment"). It is used for slippage only if that price is at most
`STALE_AFTER_SECONDS` (default 120 s) older than the order; the default is short because the "at reference"
band is only ±5 bps. Its age is shown next to every verdict that rests on it. A stale, future-dated or missing
benchmark is shown (struck through, with its age) and the comparison reads **n/a**. The order object has no
other reference or quote price field. The CSV carries `compare_source` and `benchmark_age_seconds`.

**Be clear about what this measures.** All four of our real orders came back with `price: null`, so none of
them has a Gateway reference: the two NVDAC orders are measured against the public benchmark, and the two
NVDAX orders read n/a because that feed was stale. This is a slippage and execution audit against the best
price data the API exposes. It is not a regulatory best-execution analysis (no venue comparison, no NBBO).

**Limit orders** are compared with their own limit price and labeled "vs limit (price improvement)". That
says whether the fill beat the client's limit, not how good the execution was, so limit fills are left out
of every average and of the better / at / worse counts.

**Price impact** in quote-asset units = (`executed_vwap` − compared price) × `executed_qty`, sign-flipped for
sells (for example, buying 1 at 120 against a reference of 100 costs 20). Dollar totals add only orders quoted
in a USD stablecoin (USDC, USDT, PYUSD, USD, USDG, USDS, DAI); any other quote asset is shown in its own
units and left out of $ totals, with a count of how many were left out.

## Data modes (and the sample-data disclosure)

| `FILL_LEDGER_MODE` | What you see | Access |
| --- | --- | --- |
| `sample` (default) | Bundled fixtures in `fixtures/sample/`. **Illustrative sample data, not real trading activity.** Every page shows a "Sample data" banner, statements carry a "SAMPLE STATEMENT" mark, CSV files start with a `# SAMPLE DATA` line and have `-SAMPLE` in the file name. Sample orders have no tx hash or explorer link. Reference prices in the fixtures were copied from the public price endpoint at the listed times; fills, fees, clients and failure texts are made up. | Public |
| `recorded` | Real Gateway responses from your own test organization (the bundled file has 1 test client and 4 real orders, listed below), captured with `npm run record` into `fixtures/recorded/recorded-org.json`. Banner says "Recorded" with the capture time. | Basic auth, or public with `CONSOLE_PUBLIC=true` |
| `live` | Calls Gateway on each request with your organization key. | Basic auth, always |

`live` without a key and `recorded` without a captured file fall back to `sample`, and the banner says so.
The cross-issuer price check always calls the real public price endpoint, in every mode.

## Real orders in the recorded demo

Placed on 25 Nov 2026 (WAT) by our own test organization for test client `demo-client-1`, with `scripts/real-trade.ts`.
Gateway returned `price: null` on all four, so each is compared with the public benchmark (see above).

| Time (WAT) | Order | Side | Token | Qty | Fill VWAP | Fee (USDC) | On-chain |
| --- | --- | --- | --- | --- | --- | --- | --- |
| 15:36:22 | `d171658e-589a-49c6-886a-777e3e34119c` | buy 2 USDC | NVDAX (Solana) | 0.01399055 | 142.9536 | 0.01 | [Solscan](https://solscan.io/tx/i4oucQFysHg7eCgsvhs3YTcz1KFEfjeJh184uWWFWcrLeGZ7kUuhpNQz7A9ggaACC1AtcatQnN6eU9w52qTgB3r) |
| 15:51:49 | `4091933c-92a4-452c-ba3d-d109eec57d41` | buy 1.2 USDC | NVDAC (Base) | 0.0083927 | 142.9814 | 0.0024 | [Basescan](https://basescan.org/tx/0x2b963e198ed6affe5b2a1ef5982614fd69fee5bda9989d62a7b1215729543445) |
| 15:52:13 | `13d6cd14-de1f-41f6-82cf-98c23c5ed80c` | sell | NVDAX (Solana) | 0.01399055 | 141.7974 | 0.009979 | [Solscan](https://solscan.io/tx/4BSnjwDPdgRuB48hHQFM1oLe5aBMqJsfzLahokGCvw4WBK7bSqdPTHG72TrrQsx9tY7ZpdfhvGgLjtcZvJHWEfYH) |
| 15:52:15 | `dff7eb3d-0307-4598-bdec-844a7bd56fdf` | sell | NVDAC (Base) | 0.0083927 | 142.2676 | 0.002392 | [Basescan](https://basescan.org/tx/0x2612644008740132ccf33743eb05507938dd62ba3a424c08ca6fde9cf345adb0) |

The NVDAC buy was funded from the wallet's Solana USDC; Gateway's smart routing filled it on Base.
The public NVDAX price feed was about 38 h stale at the time, so the NVDAX orders read n/a; the NVDAC feed
was fresh (about 20 s), so the NVDAC orders get a full verdict against the benchmark.

## How judges can verify

1. Open **How it works** (`/verify`): this deployment's mode, every endpoint, and these steps.
2. Open any order under **Execution audit**. "What Gateway returned for this order" shows the raw row.
   Recompute the slippage from `executed_vwap` and `price` (or, when `price` is null, the benchmark price
   and time shown on the page, which you can fetch yourself with the curl below).
3. In recorded or live mode, follow the explorer link and compare the filled quantity on chain.
4. Repeat any cross-issuer price with curl, for example:
   `curl "https://api.truemarkets.co/v1/defi/market/prices/history/point?symbol=TSLAX&timestamp=1795612800"`
5. `GET /api/health` reports the requested and effective mode and whether a key is configured.

## Run it

```bash
npm install
npm run dev            # sample mode on http://localhost:3000
npm run check          # lint + typecheck + tests
npm run build && npm start
```

Node 20.9+ (tested on Node 24). Configuration is only through environment variables; see `.env.example`.
Times and statement date ranges use `REPORT_TIMEZONE` (default `Africa/Lagos`, shown as WAT); every page
and CSV names the zone.

## Real trade and recorded responses (you run these yourself)

There is no working sandbox, so this is real money. Use a few USDC.

1. Create an organization at https://dashboard.truemarkets.co with a work email (not a personal
   trading login) and create an API key. Save the key file **outside** this repo, then set
   `TM_KEY_FILE=/path/to/key.json` in `.env.local`.
2. `npm run real-trade -- <command> --ref demo-client-1 ...`
   - `setup` (no money moves): creates a P-256 signer key at `TM_SIGNER_KEY_FILE` (mode 600, must be
     outside the repo) if missing, creates or reuses the Gateway user, prints its Solana deposit address.
     Send about 3 USDC **on Solana** to it.
   - `balances`, `quote --asset-id <id> --side buy --qty 1.2 --unit quote` (read-only, non-binding preview).
   - `buy --symbol NVDAX --usdc 2` or `buy --asset-id <listing id> --usdc 1.2 [--venue defi|cefi|smart]`
   - `sell --symbol NVDAX --qty 0.01399055` or `sell --asset-id <listing id> --qty <base qty>`
   - `buy` and `sell` place REAL orders: they ask you to type `I understand this is real money` (or pass
     `--confirm "..."`), cap buys at 10 USDC, sign the payloads with the signer key, execute, poll, and print
     VWAP, reference, fee and the explorer link.
3. `npm run record` captures users, order transactions and the three stats windows into
   `fixtures/recorded/recorded-org.json`. Review the file before committing it: it contains your
   test users' ids, `external_ref_id`s and wallet addresses.
4. Deploy with `FILL_LEDGER_MODE=recorded`, `STATEMENT_LINK_SECRET`, and either `CONSOLE_PASSWORD`
   or `CONSOLE_PUBLIC=true` for a public judge demo. No API key is needed on the host in recorded mode.

## Deploy

Works on Vercel or Render as a standard Next.js app (`npm run build`, `npm start`). Fixtures are
bundled with the server output (`outputFileTracingIncludes`). For live mode on a host, set
`TM_API_KEY_ID` and `TM_API_PRIVATE_KEY_JWK` (one-line JSON) instead of a key file.

## Security

- The API key is read on the server only (`server-only` imports); nothing is sent to the browser.
- Gateway error bodies are redacted (bearer tokens, JWTs, `private_key`, `signature`, `access_token`)
  before they reach logs or pages.
- Live and recorded modes sit behind HTTP Basic auth; with no password set they return 503.
- Basic auth compares SHA-256 digests of the user and password in constant time, answers a malformed header
  with 401, and returns 429 after 10 failed attempts from one IP in 5 minutes (in memory, per instance).
- Share links are HMAC-signed with `STATEMENT_LINK_SECRET`, expire after 7 days, and show one client only.
  To revoke every outstanding link, raise `STATEMENT_LINK_VERSION` (default 1) and redeploy; rotating the
  secret also works.
- CSV cells that start with `= + - @` (other than plain numbers) are escaped against formula injection;
  the `# ...` metadata lines are stripped of line breaks. `?meta=0` on an export gives a plain CSV.
- Malformed percent-encoding in a URL gives 404, not a server error.
- `.gitignore` excludes `.env*`, `*.pem`, key and signer files.

## Known limits

- Issuer tokens of the same stock are grouped by asset name, because the catalog has no shared id
  across issuers. It is a heuristic.
- Some issuer feeds on the public price endpoint lag or time out; those rows show "stale" or
  "no price" and are never compared.
- Failure categories are inferred from free text and are labeled as such.
- The console only sees your own organization's users.

## Project layout

`src/lib/tm` Gateway client, auth and types · `src/lib` audit, failures, staleness, issuers, CSV,
share links · `src/lib/data` mode switch and fixtures · `src/app` pages and CSV routes ·
`scripts/` real trade, record, screenshots · `tests/` Vitest.
