/**
 * Dark-mode audit on a loopback server with the E2E role fixture. Never call
 * this against a Vercel host.
 *
 * Six desks (guest, parent, daycare, staff, admin, government) at 375 and 430
 * px wide, with a saved Dark choice and the OS in dark mode:
 *   - axe color-contrast: any text under 4.5:1 (3:1 for large text) fails;
 *   - no near-black box (#000 or #101218) may sit on a light surface;
 *   - the page must actually resolve to dark.
 * The same pages are also opened on Light (the default) and must not show a
 * near-black box either. While DARK_MODE_READY is false (src/lib/theme.ts) the
 * dark pass proves a saved Dark choice still paints Light, and contrast is
 * checked on that Light page. Full-page screenshots go to artifacts/dark-mode/.
 *
 *   node scripts/dark-mode-audit.mjs            (starts vite dev on 4188)
 *   E2E_BASE=http://127.0.0.1:4173 node scripts/dark-mode-audit.mjs
 */
import { spawn } from "node:child_process";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { join } from "node:path";
import playwright from "playwright";
import AxeBuilder from "@axe-core/playwright";
import { DARK_AUDIT_DESKS, DARK_AUDIT_WIDTHS, blackBoxScript } from "./dark-mode-audit-lib.mjs";

const { chromium } = playwright;
// While dark mode is switched off (src/lib/theme.ts), a saved Dark choice and a
// dark OS must still paint Light. When it is on, they must paint Dark.
const darkReady = /export const DARK_MODE_READY: boolean = true;/.test(
  readFileSync(new URL("../src/lib/theme.ts", import.meta.url), "utf8"),
);
const outDir = join(new URL("..", import.meta.url).pathname, "artifacts/dark-mode");
mkdirSync(outDir, { recursive: true });

function assertLoopback(base) {
  const url = new URL(base);
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") throw new Error(`Refusing non-loopback host ${url.hostname}`);
}

async function portFree(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

async function waitFor(base) {
  for (let i = 0; i < 240; i += 1) {
    try {
      const res = await fetch(base);
      if (res.status < 500) return;
    } catch {
      /* booting */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server did not answer ${base}`);
}

async function ensureServer() {
  if (process.env.E2E_BASE) {
    assertLoopback(process.env.E2E_BASE);
    return { base: process.env.E2E_BASE.replace(/\/$/, ""), child: null };
  }
  const port = 4188;
  if (!(await portFree(port))) throw new Error(`${port} is busy`);
  const base = `http://127.0.0.1:${port}`;
  const child = spawn("npx", ["vite", "dev", "--host", "127.0.0.1", "--port", String(port)], {
    cwd: new URL("..", import.meta.url).pathname,
    env: Object.fromEntries(Object.entries({
      ...process.env,
      E2E_ROLE_FIXTURE: "1",
      FEATURE_GOV_PORTAL: "1",
      FEATURE_TOUR_BOOKING: "1",
      BETTER_AUTH_SECRET: "loopback-e2e-not-a-production-secret",
    }).filter(([key]) => key !== "DATABASE_URL")),
    stdio: "ignore",
    detached: true,
  });
  await waitFor(base);
  return { base, child };
}

async function seed(context, base, role, theme) {
  const res = await context.request.post(`${base}/api/e2e-seed`, {
    headers: { Origin: base, "content-type": "application/json" },
    data: { role, showcase: true, unlockHome: true, theme },
  });
  if (!res.ok()) throw new Error(`seed ${role} ${res.status()}`);
}

const failures = [];
const rows = [];

async function audit(page, desk, path, width, theme) {
  const label = `${theme} ${desk.id} ${width}px ${path}`;
  await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded", timeout: 60000 });
  await page.waitForLoadState("networkidle", { timeout: 15000 }).catch(() => undefined);
  await page.waitForTimeout(1200);
  const resolved = await page.evaluate(() => document.documentElement.dataset.resolvedTheme || "");
  const shot = `${theme}-${desk.id}-${width}-${path.replace(/[^a-z0-9]+/gi, "_").replace(/^_|_$/g, "") || "home"}.png`;
  await page.screenshot({ path: join(outDir, shot), fullPage: true }).catch(() => undefined);
  const problems = [];
  const expected = darkReady ? theme : "light";
  if (resolved !== expected) problems.push(`resolved theme is "${resolved}", expected "${expected}"`);
  // Contrast on every page the person can actually get: the dark pass, and the
  // light pass too while dark is off (that is what everyone sees).
  if (theme === "dark" || !darkReady) {
    const axe = await new AxeBuilder({ page }).withRules(["color-contrast"]).analyze();
    for (const violation of axe.violations) {
      for (const node of violation.nodes.slice(0, 8)) {
        problems.push(`contrast: ${node.target.join(" ")} — ${(node.any[0]?.message || violation.help).slice(0, 160)}`);
      }
    }
  }
  const boxes = await page.evaluate(blackBoxScript);
  for (const box of boxes.slice(0, 8)) problems.push(`black box on light surface: ${box}`);
  rows.push({ label, screenshot: shot, problems });
  if (problems.length) failures.push({ label, problems });
  console.log(`${problems.length ? "FAIL" : "PASS"} ${label}${problems.length ? `\n  - ${problems.join("\n  - ")}` : ""}`);
}

const { base, child } = await ensureServer();
assertLoopback(base);
const browser = await chromium.launch({ headless: true });
try {
  for (const theme of ["dark", "light"]) {
    for (const desk of DARK_AUDIT_DESKS) {
      for (const width of DARK_AUDIT_WIDTHS) {
        const context = await browser.newContext({ viewport: { width, height: 900 }, colorScheme: theme, deviceScaleFactor: 1 });
        await context.addInitScript((value) => {
          try { window.localStorage.setItem("kidease-theme", value); } catch { /* private mode */ }
        }, theme);
        if (desk.role) await seed(context, base, desk.role, theme);
        const page = await context.newPage();
        for (const path of desk.paths) {
          try {
            await audit(page, desk, path, width, theme);
          } catch (err) {
            failures.push({ label: `${theme} ${desk.id} ${width}px ${path}`, problems: [String(err?.message || err).slice(0, 200)] });
            console.log(`FAIL ${theme} ${desk.id} ${width}px ${path} — ${String(err?.message || err).slice(0, 200)}`);
          }
        }
        await context.close();
      }
    }
  }
} finally {
  await browser.close();
  if (child?.pid) {
    try { process.kill(-child.pid, "SIGTERM"); } catch { child.kill("SIGTERM"); }
  }
}
writeFileSync(join(outDir, "report.json"), JSON.stringify({ ok: failures.length === 0, rows }, null, 2));
console.log(`\n${rows.length} pages, ${failures.length} with problems.`);
if (failures.length && process.env.DARK_AUDIT_REPORT_ONLY !== "1") process.exitCode = 1;
