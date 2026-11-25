/**
 * Captures key pages from a running Fill Ledger (default http://localhost:3000) with the system Chrome.
 *   npx tsx scripts/screenshots.ts [baseUrl] [outDir]
 */
import { chromium } from "playwright-core";

const positional = process.argv.slice(2).filter((a) => !a.startsWith("--"));
const base = positional[0] ?? "http://localhost:3000";
const out = positional[1] ?? "../fill-ledger-shots";
// --recorded: shots of the real recorded order (fixtures/recorded), saved with a "recorded-" prefix.
const recorded = process.argv.includes("--recorded");
const prefix = recorded ? "recorded-" : "";
const client = recorded ? "7cbbeafd-c4e1-4f69-9155-8e96769c79fa" : "00000000-0000-4000-8000-000000000001";
const pages: [string, string][] = [
  ["01-overview", "/"],
  ["02-execution-audit", "/orders"],
  ...((recorded
    ? [
        ["03-order-nvdac-buy-fresh-benchmark", "/orders/4091933c-92a4-452c-ba3d-d109eec57d41"],
        ["04-order-nvdax-buy-stale-benchmark", "/orders/d171658e-589a-49c6-886a-777e3e34119c"],
        ["04b-order-nvdac-sell", "/orders/dff7eb3d-0307-4598-bdec-844a7bd56fdf"],
      ]
    : [
        ["03-order-filled", "/orders/5a3b1e00-0000-4000-8000-000000000001"],
        ["04-order-failed", "/orders/5a3b1e00-0000-4000-8000-000000000006"],
      ]) as [string, string][]),
  ["05-clients", "/clients"],
  ["06-client-statement", `/clients/${client}`],
  ["07-verify", "/verify"],
  ["08-not-found", "/orders/does-not-exist"],
  ...((recorded ? [["10-order-raw-gateway-row", "/orders/4091933c-92a4-452c-ba3d-d109eec57d41"]] : []) as [string, string][]),
];

async function main() {
  const browser = await chromium.launch({ executablePath: process.env.CHROME ?? "/usr/bin/google-chrome", args: ["--no-sandbox"] });
  for (const [vp, w, h] of [["desktop", 1440, 900], ["mobile", 390, 844]] as const) {
    const ctx = await browser.newContext({ viewport: { width: w, height: h }, deviceScaleFactor: vp === "mobile" ? 2 : 1, timezoneId: "Africa/Lagos" });
    const page = await ctx.newPage();
    for (const [name, path] of pages) {
      await page.goto(base + path, { waitUntil: "networkidle", timeout: 60_000 });
      if (name.includes("raw-gateway-row")) await page.click("details > summary");
      await page.screenshot({ path: `${out}/${prefix}${name}-${vp}.png`, fullPage: true });
      console.log(`${name}-${vp}.png`);
    }
    if (vp === "desktop") {
      await page.goto(`${base}/clients/${client}`, { waitUntil: "networkidle" });
      await page.emulateMedia({ media: "print" });
      await page.pdf({ path: `${out}/${prefix}09-client-statement-print.pdf`, format: "A4", printBackground: true });
      await page.screenshot({ path: `${out}/${prefix}09-client-statement-print-${vp}.png`, fullPage: true });
      console.log("09-client-statement-print.pdf");
    }
    await ctx.close();
  }
  await browser.close();
}
main().catch((e) => {
  console.error(e);
  process.exit(1);
});
