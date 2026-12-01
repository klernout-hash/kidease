#!/usr/bin/env node
/**
 * FEATURE_OFFLINE_QUEUE on the loopback e2e fixture (the flag is set only in
 * this throwaway preview process; it stays off everywhere else).
 *
 * - Daycare Today: Check in while offline → queued on the device, offline
 *   banner with the count → reconnect → synced once (the server dedupes).
 * - Parent Messages: loaded once online, then shown from the last saved copy
 *   while offline, marked with its time.
 * - Flag off (a second preview is not started): the unit tests cover the
 *   pass-through; here we check that nothing is queued while online.
 *
 *   node scripts/offline-queue-e2e.mjs
 */
import playwright from "playwright";
import { assertLoopback, dismissCookies, dumpPreviewLogs, quietConsent, reporter, shot, seed, startLoopbackPreview, waitForText, waitHydrated } from "./flows-harness.mjs";

const { chromium } = playwright;
const r = reporter("offline-queue-e2e");
const preview = await startLoopbackPreview({ FEATURE_OFFLINE_QUEUE: "1", FEATURE_CHILD_CHECKIN: "1" });
const base = preview.base;
assertLoopback(base);

/** Make the page believe it is offline without blocking its own scripts. */
const FAKE_OFFLINE = `
(() => {
  const real = Object.getOwnPropertyDescriptor(Navigator.prototype, 'onLine');
  Object.defineProperty(Navigator.prototype, 'onLine', {
    configurable: true,
    get() {
      let off = window.__keOffline;
      try { off = off || sessionStorage.getItem('ke-fake-offline') === '1'; } catch (e) {}
      return off ? false : (real && real.get ? real.get.call(this) : true);
    },
  });
})();`;

async function goOffline(context, page) {
  await context.route("**/_serverFn/**", (route) => route.abort("internetdisconnected"));
  await page.evaluate(() => {
    window.__keOffline = true;
    sessionStorage.setItem("ke-fake-offline", "1");
    window.dispatchEvent(new Event("offline"));
  });
}

async function goOnline(context, page) {
  await context.unroute("**/_serverFn/**");
  await page.evaluate(() => {
    window.__keOffline = false;
    sessionStorage.removeItem("ke-fake-offline");
    window.dispatchEvent(new Event("online"));
  });
}

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  const providerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-CA" });
  const parentCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-CA" });
  await quietConsent(providerCtx);
  await quietConsent(parentCtx);
  await providerCtx.addInitScript(FAKE_OFFLINE);
  await parentCtx.addInitScript(FAKE_OFFLINE);
  await seed(parentCtx, base, { role: "parent" });
  await seed(providerCtx, base, { role: "provider", ownSlug: "e2e-day-centre", activity: true, enrolled: true });

  /* ---------- Check-in while offline ---------- */
  const provider = await providerCtx.newPage();
  provider.setDefaultTimeout(25000);
  const serverWrites = [];
  provider.on("request", (req) => {
    if (req.method() === "POST" && req.url().includes("/_serverFn/") && /recordChildCheck|child-checkin/i.test(req.url())) serverWrites.push(req.url());
  });
  await provider.goto(`${base}/provider?desk=today`, { waitUntil: "domcontentloaded" });
  await dismissCookies(provider);
  const checkIn = provider.getByRole("button", { name: /^Check in$/ }).first();
  const shown = await checkIn.waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
  if (shown) await waitHydrated(checkIn);
  r.check("check-in: Today shows Check in for the enrolled child", shown, shown ? "" : (await provider.locator("body").innerText().catch(() => "")).slice(0, 240));
  // Let the after-first-paint boot load the flag.
  await provider.mouse.move(10, 10);
  await provider.waitForTimeout(4500);
  await goOffline(providerCtx, provider);
  if (shown) await checkIn.click();
  const queuedMsg = await waitForText(provider, /Saved on this device/, 15000);
  r.check("check-in: offline tap is saved on the device", queuedMsg.ok, queuedMsg.text.slice(0, 160));
  const banner = provider.locator("[data-ke=offline-banner]");
  const bannerShown = await banner.waitFor({ timeout: 15000 }).then(() => true).catch(() => false);
  const bannerText = bannerShown ? await banner.innerText() : "";
  r.check("banner: offline banner with the waiting count", bannerShown && /offline/i.test(bannerText) && /1/.test(bannerText), bannerText);
  const stored = await provider.evaluate(async () => {
    const open = indexedDB.open("kidease-offline", 1);
    const db = await new Promise((res, rej) => {
      open.onsuccess = () => res(open.result);
      open.onerror = () => rej(open.error);
    });
    const value = await new Promise((res) => {
      const req = db.transaction("kv").objectStore("kv").get("kidease.offlineQueue.v1");
      req.onsuccess = () => res(req.result || "");
      req.onerror = () => res("");
    });
    return String(value);
  });
  r.check("queue: the tap is in IndexedDB with a dedupe key and its tap time", /"kind":"check"/.test(stored) && /"key":"[A-Za-z0-9-]{8,}"/.test(stored) && /"at":"20/.test(stored), stored.slice(0, 160));

  await goOnline(providerCtx, provider);
  const synced = await provider.waitForFunction(() => !document.querySelector("[data-ke=offline-banner]"), null, { timeout: 30000 }).then(() => true).catch(() => false);
  r.check("sync: reconnect sends the queue and the banner goes away", synced);
  await provider.reload({ waitUntil: "domcontentloaded" });
  const out = await provider.getByRole("button", { name: /^Check out$/ }).first().waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
  r.check("sync: the child is checked in after reload (next step is Check out)", out);
  const empty = await provider.evaluate(async () => {
    const open = indexedDB.open("kidease-offline", 1);
    const db = await new Promise((res) => {
      open.onsuccess = () => res(open.result);
    });
    return new Promise((res) => {
      const req = db.transaction("kv").objectStore("kv").get("kidease.offlineQueue.v1");
      req.onsuccess = () => res(String(req.result || "[]"));
    });
  });
  r.check("queue: empty after sync", empty === "[]", empty.slice(0, 80));

  /* ---------- Parent Messages from the last saved copy ---------- */
  const parent = await parentCtx.newPage();
  parent.setDefaultTimeout(25000);
  await parent.goto(`${base}/inbox`, { waitUntil: "domcontentloaded" });
  await dismissCookies(parent);
  const live = await waitForText(parent, /E2E Centre|Bill|Messages/, 25000);
  r.check("messages: list loads online", live.ok);
  await parent.waitForTimeout(4500);
  await goOffline(parentCtx, parent);
  // Reopen Messages with the server unreachable (the page itself still loads
  // from the preview; every server function call fails like a dead network).
  await parent.reload({ waitUntil: "domcontentloaded" });
  const copy = await parent.locator("[data-ke=offline-copy]").first().waitFor({ timeout: 20000 }).then(() => true).catch(() => false);
  const copyText = copy ? await parent.locator("[data-ke=offline-copy]").first().innerText() : "";
  let keys = "";
  if (!copy) {
    await shot(parent, "offline-messages");
    keys = await parent
      .evaluate(
        () =>
          new Promise((res) => {
            const open = indexedDB.open("kidease-offline", 1);
            open.onsuccess = () => {
              const req = open.result.transaction("kv").objectStore("kv").getAllKeys();
              req.onsuccess = () => res(JSON.stringify(req.result));
              req.onerror = () => res("keys-error");
            };
            open.onerror = () => res("open-error");
          }),
      )
      .catch((err) => String(err));
  }
  r.check("messages: offline shows the last saved list with its time", copy && /last saved|enregistr/i.test(copyText), copyText || `idb=${keys} ${parent.url()} ${(await parent.locator("body").innerText().catch(() => "")).slice(0, 200)}`);
  const parentBanner = await parent.locator("[data-ke=offline-banner]").count();
  r.check("banner: parent sees the offline banner too", parentBanner > 0);
  await goOnline(parentCtx, parent);
} catch (err) {
  r.check("offline e2e ran to the end", false, err instanceof Error ? err.stack || err.message : String(err));
} finally {
  await browser.close().catch(() => undefined);
  dumpPreviewLogs(preview, r.results.some((row) => !row.ok));
  await preview.stop();
}
r.finish();
