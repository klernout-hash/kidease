/**
 * Axe on the key pages, English and French, then the main screen of each of
 * the six desks (guest, parent, daycare, staff, admin, government) signed in
 * with the loopback role fixtures. Fails on serious and critical violations only.
 * Desk scans run only on a loopback origin; they are skipped elsewhere.
 *
 *   node scripts/a11y-axe.mjs --start-preview
 *   BASE_URL=http://127.0.0.1:8081 node scripts/a11y-axe.mjs
 */
import { spawn } from "node:child_process";
import { copyFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium } from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { AXE_DESK_PAGES, AXE_DESK_ROLES, AXE_PAGES, blockingViolations, listingPathFromHref, loopbackOrigin } from "./a11y-axe-lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const startPreview = process.argv.includes("--start-preview");
const origin = (process.env.BASE_URL || "http://127.0.0.1:8081").replace(/\/$/, "");

function wait(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function originReady(url) {
  const deadline = Date.now() + Number(process.env.E2E_PREVIEW_WAIT_MS || 90000);
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status < 500) return;
    } catch {
      /* preview still booting */
    }
    await wait(500);
  }
  throw new Error(`Preview did not answer ${url}`);
}

function stagePglite() {
  const dest = join(root, ".vercel/output/functions/__server.func");
  const srcDir = join(root, "node_modules/@electric-sql/pglite/dist");
  for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
    copyFileSync(join(srcDir, name), join(dest, name));
  }
}

function bootPreview() {
  const env = { ...process.env };
  if (!String(env.DATABASE_URL || "").trim()) {
    delete env.VERCEL;
    stagePglite();
  }
  // Loopback role fixtures for the desk scans (same switches as cross-desk-reload).
  env.E2E_ROLE_FIXTURE = "1";
  env.FEATURE_GOV_PORTAL = env.FEATURE_GOV_PORTAL || "1";
  env.BETTER_AUTH_SECRET = env.BETTER_AUTH_SECRET || "loopback-e2e-not-a-production-secret";
  const child = spawn("npm", ["run", "preview"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    env,
    detached: true,
  });
  child.stdout.on("data", (buf) => process.stdout.write(buf));
  child.stderr.on("data", (buf) => process.stderr.write(buf));
  return child;
}

function stopPreview(child) {
  if (!child?.pid) return;
  try {
    process.kill(-child.pid, "SIGTERM");
  } catch {
    child.kill("SIGTERM");
  }
}

async function scan(page, id, path, { settle = false } = {}) {
  const url = new URL(path, origin).href;
  const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: 45000 });
  const status = response?.status() ?? 0;
  // Signed-in desks hydrate their main panel after load. Give them a moment so axe sees it.
  if (settle) {
    await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => {});
    await page.locator("main").first().waitFor({ state: "visible", timeout: 15000 }).catch(() => {});
  }
  const results = await new AxeBuilder({ page }).analyze();
  const blocking = blockingViolations(results.violations);
  return {
    id,
    path,
    status,
    blocking: blocking.map((item) => ({
      id: item.id,
      impact: item.impact,
      help: item.help,
      nodes: (item.nodes || []).slice(0, 5).map((node) => ({
        target: node.target?.join(" ") || "",
        html: String(node.html || "").slice(0, 240),
        summary: String(node.failureSummary || "").slice(0, 300),
      })),
    })),
  };
}

async function firstListing(page, searchPath) {
  const url = new URL(searchPath, origin);
  if (!url.searchParams.has("q")) url.searchParams.set("q", "Winnipeg, MB");
  await page.goto(url.href, { waitUntil: "domcontentloaded", timeout: 45000 });
  const link = page.locator('a[href*="/daycare/"]:not([href*="/daycare/city"])').first();
  const found = await link.waitFor({ state: "attached", timeout: 20000 }).then(() => true).catch(() => false);
  if (!found) return null;
  return listingPathFromHref((await link.getAttribute("href")) || "");
}

async function seedRole(context, role) {
  const res = await context.request.post(new URL("/api/e2e-seed", origin).href, {
    headers: { Origin: origin, "content-type": "application/json" },
    data: { role, showcase: true, unlockHome: true },
  });
  if (!res.ok()) throw new Error(`seed ${role} ${res.status()}`);
}

/** One fresh browser context per desk so sessions never mix. */
async function scanDesks(browser) {
  const reports = [];
  if (!loopbackOrigin(origin)) {
    console.log(`[a11y] desk scans skipped: ${origin} is not loopback`);
    return reports;
  }
  for (const role of AXE_DESK_ROLES) {
    const pages = AXE_DESK_PAGES.filter((item) => item.role === role);
    if (!pages.length) continue;
    const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
    try {
      if (role !== "guest") await seedRole(context, role);
      const page = await context.newPage();
      for (const item of pages) reports.push(await scan(page, item.id, item.path, { settle: true }));
    } catch (err) {
      reports.push({
        id: `${role}-desk`,
        path: "",
        status: 0,
        blocking: [{ id: "desk-scan-failed", impact: "critical", help: err instanceof Error ? err.message : String(err), nodes: [] }],
      });
    } finally {
      await context.close();
    }
  }
  return reports;
}

async function main() {
  let preview = null;
  if (startPreview) {
    preview = bootPreview();
    await originReady(`${origin}/`);
  }
  const browser = await chromium.launch();
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  const reports = [];
  try {
    for (const item of AXE_PAGES) reports.push(await scan(page, item.id, item.path));
    const listing = await firstListing(page, "/search");
    const listingFr = await firstListing(page, "/fr/search");
    if (listing) reports.push(await scan(page, "listing", listing));
    else reports.push({ id: "listing", path: "/search", status: 0, blocking: [{ id: "missing-listing", impact: "critical", help: "Search did not link to a listing.", nodes: [] }] });
    if (listingFr) reports.push(await scan(page, "listing-fr", listingFr));
    else reports.push({ id: "listing-fr", path: "/fr/search", status: 0, blocking: [{ id: "missing-listing", impact: "critical", help: "French search did not link to a listing.", nodes: [] }] });
    await context.close();
    reports.push(...(await scanDesks(browser)));
  } finally {
    await browser.close();
    stopPreview(preview);
  }
  const failed = reports.filter((item) => item.blocking.length > 0);
  console.log(JSON.stringify({ ok: failed.length === 0, pages: reports.length, failed }, null, 2));
  if (failed.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err instanceof Error ? err.message : String(err));
  process.exit(1);
});
