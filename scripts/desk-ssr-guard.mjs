#!/usr/bin/env node
/**
 * Server-rendered desks: who gets what in the first HTML.
 *
 * Runs against a loopback preview of the build in --root (default: this
 * checkout). Seeds a parent and a daycare (loopback fixture), then fetches
 * the raw server HTML (no JavaScript) as a guest, as the parent and as the
 * daycare:
 *   - the parent's own /parent HTML already contains the desk (signed-in
 *     render, the parent's id) and the daycare's /provider HTML contains its centre;
 *   - a guest gets no desk and no account data at all;
 *   - the other role gets none of the first role's desk data;
 *   - no session token is ever written into the HTML.
 *
 *   node scripts/desk-ssr-guard.mjs [--root path]
 */
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import playwright from "playwright";
import { assertLoopback, seed, startPreview } from "./loopback-preview.mjs";

const here = dirname(fileURLToPath(import.meta.url));
const argv = process.argv.slice(2);
const rootArg = argv.indexOf("--root") >= 0 ? argv[argv.indexOf("--root") + 1] : join(here, "..");
const results = [];
function check(label, ok, detail = "") {
  results.push({ label, ok: Boolean(ok) });
  console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? ` — ${String(detail).slice(0, 300).replace(/\s+/g, " ")}` : ""}`);
}

/**
 * The raw server HTML of a document, as this account's browser would get it,
 * with JavaScript off (nothing runs after the server render). A real page is
 * used so the browser's own cookie rules apply on loopback.
 */
async function html(browser, storage, base, path) {
  const context = await browser.newContext({ javaScriptEnabled: false, storageState: storage || undefined });
  try {
    const page = await context.newPage();
    const res = await page.goto(`${base}${path}`, { waitUntil: "domcontentloaded", timeout: 60000 });
    const finalUrl = new URL(page.url());
    const redirected = `${finalUrl.pathname}${finalUrl.search}` !== path;
    return { status: res?.status() || 0, location: redirected ? `${finalUrl.pathname}${finalUrl.search}` : "", body: redirected && /\/login/.test(finalUrl.pathname) ? "" : (await res?.text().catch(() => "")) || "" };
  } finally {
    await context.close();
  }
}

const preview = await startPreview(resolve(rootArg));
const base = preview.base;
assertLoopback(base);
const browser = await playwright.chromium.launch({ headless: true, args: ["--no-sandbox"] });
try {
  const guestCtx = await browser.newContext();
  const parentCtx = await browser.newContext();
  const providerCtx = await browser.newContext();
  await seed(parentCtx, base, { role: "parent", showcase: true, unlockHome: true });
  await seed(providerCtx, base, { role: "provider", showcase: true });
  const parentState = await parentCtx.storageState();
  const providerState = await providerCtx.storageState();
  const cookieValues = [...(await parentCtx.cookies()), ...(await providerCtx.cookies())]
    .filter((c) => /session|token/i.test(c.name) && c.value.length > 12)
    .map((c) => decodeURIComponent(c.value).split(".")[0]);

  // Signed-in: the desk is in the first HTML.
  const parentHome = await html(browser, parentState, base, "/parent");
  const parentId = (parentHome.body.match(/data-ke="parent-identity" data-user-id="([^"]+)"/) || [])[1] || "";
  check("parent: /parent server HTML already contains the parent home", parentHome.status === 200 && /data-ke="parent-home-title"/.test(parentHome.body), `status=${parentHome.status}`);
  check("parent: the desk is rendered for this parent", Boolean(parentId), parentId);
  const today = await html(browser, providerState, base, "/provider?desk=today");
  check("daycare: /provider server HTML already contains the centre", today.status === 200 && /E2E Centre/.test(today.body) && !/data-ke="provider-today-loading"/.test(today.body), `status=${today.status}`);

  // Guest: no desk, no account.
  for (const path of ["/parent", "/provider?desk=today", "/fr/parent", "/fr/provider?desk=today"]) {
    const page = await html(browser, null, base, path);
    const leaked = /data-ke="parent-identity"|data-ke="parent-home-title"|Leo Parent|Patel family|@kidease\.test|"sessionUser":\{/.test(page.body);
    check(`guest: ${path} has no desk or account data`, !leaked, `status=${page.status} location=${page.location}`);
  }

  // Other role: no data of the first.
  const crossParent = await html(browser, providerState, base, "/parent");
  // The daycare is sent to its own desk. Its own requests can name the
  // parent who asked (that is the daycare's data); the parent's desk and
  // account must not be there.
  // Anything that names the parent must already be in the daycare's own desk
  // (requests it received), never something only the parent's desk has.
  const parentMarks = [/data-ke="parent-identity"/, /data-ke="parent-home-title"/, /e2e-parent@kidease\.test/, ...(parentId ? [new RegExp(parentId)] : [])];
  const crossHits = parentMarks.filter((re) => re.test(crossParent.body));
  const notOwn = crossHits.filter((re) => !re.test(today.body));
  check(
    "daycare visiting /parent gets no parent desk and not the parent's account",
    !/data-ke="parent-identity"|data-ke="parent-home-title"/.test(crossParent.body) && notOwn.length === 0,
    `status=${crossParent.status} location=${crossParent.location} parent marks seen=${crossHits.map(String).join(" ") || "none"} not in own desk=${notOwn.map(String).join(" ") || "none"}`,
  );
  const crossProvider = await html(browser, parentState, base, "/provider?desk=today");
  const providerId = (today.body.match(/"sessionUser":\{"id":"([^"]+)"|sessionUser:\{id:"([^"]+)"/) || []).slice(1).find(Boolean) || "";
  check(
    "parent visiting /provider gets no daycare desk and not the daycare's account",
    !/Patel family|Okafor family|e2e-provider@kidease\.test|data-ke="provider-today-loading"|data-ke="today-rooms"/.test(crossProvider.body) &&
      !(providerId && crossProvider.body.includes(providerId)),
    `status=${crossProvider.status} location=${crossProvider.location}`,
  );
  check("the parent's /parent HTML has no daycare desk data", !/Patel family|Okafor family|e2e-provider@kidease\.test/.test(parentHome.body));
  check("the daycare's /provider HTML has no parent account data", !/e2e-parent@kidease\.test/.test(today.body));

  // Never a session token in HTML.
  const allHtml = [parentHome.body, today.body, crossParent.body, crossProvider.body].join("\n");
  check("no session token in any server HTML", cookieValues.length > 0 && cookieValues.every((v) => v.length < 12 || !allHtml.includes(v)), `${cookieValues.length} cookies checked`);
} catch (err) {
  check("desk SSR guard ran to the end", false, err instanceof Error ? err.stack || err.message : String(err));
} finally {
  await browser.close().catch(() => undefined);
  await preview.stop();
}
const failed = results.filter((r) => !r.ok);
console.log(`\ndesk-ssr-guard: ${results.length - failed.length}/${results.length} passed`);
if (failed.length) process.exitCode = 1;
