#!/usr/bin/env node
/**
 * Minimal Playwright smoke for CI / local preview.
 *
 *   npm run e2e                  # skip (exit 0) without BASE_URL
 *   npm run e2e:preview          # vite preview on :8081, then smoke
 *   BASE_URL=https://… BROWSER_ALLOW_EXTERNAL_HOST=1 npm run e2e
 *
 * Does not charge Stripe or submit OTPs. See docs/e2e.md.
 */
import { copyFileSync, mkdirSync, writeFileSync } from "node:fs";
import http from "node:http";
import https from "node:https";
import { spawn } from "node:child_process";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { chromium, webkit } from "playwright";
import { runDeskShellPass } from "./desk-shell-viewports.mjs";
import { runIpadViewportPass } from "./ipad-viewports.mjs";
import {
  runPhoneViewportPass,
  runMobileLayoutRegression,
  runPhoneIssuePass,
} from "./phone-viewports.mjs";
import { runFoldResizePass } from "./fold-resize.mjs";
import { STORE_GROUP_NAMES, runStoreViewportPass } from "./store-viewports.mjs";
import { runDesktopVisualPass } from "./desktop-visual.mjs";
import { daycareHeaderGeometry, daycareHeaderWidths } from "./fixtures/daycare-header-geometry.mjs";
import { captureAppStoreAvailability } from "./app-store-availability.mjs";
import { checkedOutputPath, checkedUrl, smokeAllowedOutputDirs } from "./browser-guard.mjs";
import { withNetRetry } from "./e2e-net.mjs";
import { isSearchMapServerFnPath } from "./server-fn-ids.mjs";
import {
  ADMIN_API_SMOKE_PATHS,
  classifyAdminApiGate,
  classifyAdminGate,
  classifyParentGuestGate,
  classifyProviderGuestGate,
  classifyPublicHealth,
  HEALTH_SMOKE_PATH,
  DEFAULT_PREVIEW_ORIGIN,
  FR_CITY_HUB_SLUGS,
  frenchCityHubSsrOk,
  gapJobsPageOk,
  homepageLooksLive,
  loginPageLooksLive,
  ciPlaywrightRetries,
  loadQuarantine,
  parseE2eArgs,
  skipReason,
  selectedStores,
  smokeGroupSelected,
  splitSmokeResults,
  visualCheckBlocks,
  SMOKE_PATHS,
  targetOrigin,
} from "./e2e-smoke-lib.mjs";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const args = parseE2eArgs(process.argv.slice(2), process.env);
let quarantineChecks = [];
try {
  quarantineChecks = loadQuarantine(join(root, "e2e/quarantine.json"));
} catch (err) {
  console.error(
    JSON.stringify({ ok: false, error: err instanceof Error ? err.message : String(err) }, null, 2),
  );
  process.exit(1);
}
if (args.error) {
  console.error(JSON.stringify({ ok: false, error: args.error }, null, 2));
  process.exit(1);
}

const skipped = skipReason(args);
if (skipped) {
  const verdict = { ok: true, skipped: true, reason: skipped };
  console.log(JSON.stringify(verdict, null, 2));
  process.exit(0);
}

const origin = targetOrigin(args) || DEFAULT_PREVIEW_ORIGIN;
checkedUrl(origin.endsWith("/") ? origin : `${origin}/`);

const allowedOut = smokeAllowedOutputDirs();
const outDir = checkedOutputPath(join(args.outDir, ".keep"), allowedOut, "e2e artifacts");
mkdirSync(dirname(outDir), { recursive: true });
const verdictPath = join(dirname(outDir), "verdict.json");

const timeoutMs = Number(process.env.E2E_TIMEOUT_MS || 45000);
// Phones and tablets: the header's drawer button. The website (1024px and wider with a mouse)
// hides it and draws the one shared header with the menu pill instead (src/components/account-menu-pill.tsx).
const HEADER_MENU_SELECTOR = 'header [aria-controls="ke-nav-drawer"]';
const ACCOUNT_PILL_SELECTOR = 'header [data-menu="account-pill"]';
const ACCOUNT_MENU_ROOT = '[data-ke="account-menu"]';
const VISIBLE_HEADER_MENU = `${ACCOUNT_PILL_SELECTOR}:visible, ${HEADER_MENU_SELECTOR}:visible`;
// Same test as useWebsiteLayout (src/lib/use-website-layout.ts) and styles.css ke-one-header.
const WEBSITE_LAYOUT_QUERY = "(min-width: 1024px) and (hover: hover) and (pointer: fine)";

/**
 * True when the page draws the website header (the menu pill). The pill only appears after
 * hydration, so decide from the window, never from whether the pill is on screen yet.
 */
async function onWebsiteHeader(page) {
  return page.evaluate((query) => {
    const runtime = document.documentElement.dataset.runtime || "";
    return matchMedia(query).matches && runtime !== "ios" && runtime !== "android";
  }, WEBSITE_LAYOUT_QUERY);
}

/** Waits for the menu pill on the website. Returns false on phones and tablets. */
async function websitePill(page) {
  if (!(await onWebsiteHeader(page))) return false;
  await page
    .locator(`${ACCOUNT_PILL_SELECTOR}:visible`)
    .first()
    .waitFor({ state: "visible", timeout: timeoutMs });
  return true;
}
const results = [];
let previewChild = null;

async function dismissCookieBar(page) {
  const bar = page.locator('[data-ke="cookie-consent"]');
  if ((await bar.count()) === 0) return;
  await page
    .locator('[data-ke="cookie-essential"]')
    .click({ timeout: 5000 })
    .catch(() => {});
  const hidden = await bar
    .waitFor({ state: "hidden", timeout: 3000 })
    .then(() => true)
    .catch(() => false);
  if (!hidden)
    await page.evaluate(() => document.querySelector('[data-ke="cookie-consent"]')?.remove());
}

async function compactSurfaceSpacingSmoke(browser, base) {
  const widths = [
    [320, 568],
    [390, 844],
    [768, 1024],
    [1024, 768],
    [1366, 1024],
  ];
  const problems = [];
  for (const [width, height] of widths) {
    const page = await browser.newPage({
      viewport: { width, height },
      locale: "en-CA",
      hasTouch: true,
      reducedMotion: "reduce",
    });
    try {
      for (const path of ["/login", "/fr/login", "/menu", "/signup"]) {
        const label = `${path} ${width}x${height}`;
        try {
          const url = new URL(path, base);
          url.searchParams.set("app", "1");
          const response = await page.goto(url.href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          if (response?.status() !== 200) throw new Error(`HTTP ${response?.status()}`);
          await dismissCookieBar(page);
          const selector =
            path === "/menu"
              ? '[data-ke="app-menu"], [data-ke="phone-menu-groups"]'
              : path === "/signup"
                ? 'main:has([data-ke="parent-signup"]) > div'
                : '[data-ke="login-split"] > div:last-child > div';
          const surface = page.locator(selector).filter({ visible: true }).first();
          await surface.waitFor({ timeout: timeoutMs });
          await page.evaluate(async () => {
            document.documentElement.style.setProperty("--ke-safe-bottom", "34px");
            await document.fonts.ready;
            const frame = () =>
              new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
            await frame();
            window.scrollTo({ top: document.scrollingElement.scrollHeight, behavior: "instant" });
            await frame();
          });
          const layout = await surface.evaluate((node, route) => {
            const visible = (el) =>
              el && el.getClientRects().length > 0 && getComputedStyle(el).visibility === "visible";
            const items = [
              ...node.querySelectorAll("a, button, input, select, summary, p, li"),
            ].filter(
              (el) =>
                visible(el) &&
                el.getBoundingClientRect().height > 1 &&
                !el.closest("[hidden], .sr-only"),
            );
            if (!items.length) throw new Error("No visible content in the surface");
            const lastBottom = Math.max(...items.map((el) => el.getBoundingClientRect().bottom));
            const shell = node.closest('[data-ke="shell-frame"]');
            const tabs = shell.querySelector('[data-ke="app-tab-bar"]');
            const footer = shell.querySelector(".ke-site-footer");
            // Sign-in is a card centred in the page: measure the space inside the card itself.
            const wideLogin = route.endsWith("/login");
            let end = node.getBoundingClientRect().bottom;
            if (!wideLogin && !visible(footer)) {
              // The Help bubble floats and can be dragged anywhere, so it never ends the surface.
              // The tab bar is a short bar along the bottom on phones and tablets. On the
              // website it sits in the top header and never ends the surface.
              if (
                visible(tabs) &&
                tabs.getBoundingClientRect().height < innerHeight * 0.5 &&
                tabs.getBoundingClientRect().top > innerHeight * 0.5
              ) {
                end = tabs.getBoundingClientRect().top;
              } else if (document.scrollingElement.scrollHeight <= innerHeight) {
                end = innerHeight;
              } else {
                end = shell.getBoundingClientRect().bottom;
              }
            }
            const safe =
              parseFloat(getComputedStyle(shell).getPropertyValue("--ke-safe-bottom")) || 0;
            return {
              gap: end - lastBottom,
              max:
                24 +
                (visible(tabs) &&
                tabs.getBoundingClientRect().height < innerHeight * 0.5 &&
                tabs.getBoundingClientRect().top > innerHeight * 0.5
                  ? 0
                  : safe),
            };
          }, path);
          if (layout.gap < -1 || layout.gap > layout.max + 1) {
            throw new Error(`bottom gap ${layout.gap.toFixed(1)}px (expected 0–${layout.max}px)`);
          }
        } catch (error) {
          problems.push(`${label}: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
    } finally {
      await page.close();
    }
  }
  return problems;
}

async function daycareLicensingSmoke(browser, base) {
  const page = await browser.newPage({ viewport: { width: 390, height: 844 }, locale: "en-CA" });
  const prefix = "kidease.daycare-licensing.v1.";
  const regionKey = prefix + "last-region";
  const open = async (path) => {
    const response = await page.goto(new URL(path, base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    if (response?.status() !== 200) throw new Error("Expected a public licensing guide");
    await dismissCookieBar(page);
  };
  const assertFits = async (region) => {
    const fits = await region.evaluate((node) => node.scrollWidth <= node.clientWidth + 1);
    if (!fits) throw new Error("The licensing checklist does not fit its viewport");
  };
  try {
    await open("/start-a-daycare?pt=AB#start-daycare-pt");
    const checklist = page.getByRole("region", { name: "Your licensing checklist" });
    await checklist.waitFor({ timeout: timeoutMs });
    await page.waitForFunction((key) => localStorage.getItem(key) === "AB", regionKey);
    if ((await checklist.getByRole("checkbox").count()) !== 6)
      throw new Error("Expected six checklist steps");
    const first = checklist.getByRole("checkbox").first();
    await first.focus();
    await page.keyboard.press("Space");
    await page.waitForFunction((key) => localStorage.getItem(key) === '["pathway"]', prefix + "AB");
    await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs });
    await page.waitForFunction(
      () => document.querySelector('input[aria-describedby="licensing-detail-pathway"]')?.checked,
    );
    await assertFits(checklist);
    await checklist.screenshot({
      path: join(dirname(outDir), "licensing-checklist-390.png"),
      timeout: timeoutMs,
    });

    await open("/start-a-daycare?pt=PE#start-daycare-pt");
    await page.waitForFunction((key) => localStorage.getItem(key) === "PE", regionKey);
    if (await first.isChecked()) throw new Error("Progress crossed jurisdiction boundaries");
    await open("/start-a-daycare");
    await page
      .getByRole("link", { name: "Continue: Prince Edward Island" })
      .waitFor({ timeout: timeoutMs });

    await open("/start-a-daycare?pt=MB#start-daycare-pt");
    const mbCentre = checklist.getByRole("link", {
      name: "Centre or nursery school information session",
    });
    const mbHome = checklist.getByRole("link", {
      name: "Home-based child care information session",
    });
    await mbCentre.waitFor({ timeout: timeoutMs });
    await mbHome.waitFor({ timeout: timeoutMs });
    if (
      !(await mbCentre.getAttribute("href"))?.includes("/centrebased_childcare/") ||
      !(await mbHome.getAttribute("href"))?.includes("/homebased_childcare/")
    ) {
      throw new Error("Manitoba's English centre and home links must point to their own sessions");
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await open("/fr/start-a-daycare?pt=MB#start-daycare-pt");
    const mbFr = page.getByRole("region", { name: "Votre liste de vérification pour le permis" });
    for (const [name, path] of [
      ["Séance d’information : centre ou prématernelle", "/centrebased_childcare/"],
      ["Séance d’information : garderie familiale", "/homebased_childcare/"],
    ]) {
      const session = mbFr.getByRole("link", { name });
      await session.waitFor({ timeout: timeoutMs });
      const href = await session.getAttribute("href");
      if (!href?.includes(path) || !href.endsWith("orientation_session.fr.html")) {
        throw new Error("Manitoba's French links must point to the French centre or home session");
      }
    }

    await open("/fr/start-a-daycare?pt=AB#start-daycare-pt");
    const french = page.getByRole("region", { name: "Votre liste de vérification pour le permis" });
    await french.waitFor({ timeout: timeoutMs });
    await page.waitForFunction(
      () => document.querySelector('input[aria-describedby="licensing-detail-pathway"]')?.checked,
    );
    await assertFits(french);
    await french.screenshot({
      path: join(dirname(outDir), "licensing-checklist-1280-fr.png"),
      timeout: timeoutMs,
    });
    record("daycare-licensing-guest", true, {
      note: "390 EN and 1280 FR, keyboard, reload, remembered jurisdiction, isolated progress and distinct Manitoba links",
    });
  } catch (err) {
    record("daycare-licensing-guest", false, {
      note: err instanceof Error ? err.message : String(err),
    });
  } finally {
    await page.close();
  }
}

async function settleMockCheckout(page) {
  // The panel assigns the mock Checkout URL. Wait until that navigation commits
  // so the next page.goto is not interrupted. The script never pays.
  await page.waitForURL(/checkout\.stripe\.com/, { timeout: 15000 }).catch(async () => {
    await page.evaluate(() => window.stop()).catch(() => {});
  });
}

async function setFixture(
  context,
  base,
  { role, plan, own, activity, attention, engagement } = {},
) {
  await context.clearCookies();
  // Up to 2 retries on CI and locally for ECONNRESET and the same connection errors.
  const res = await withNetRetry(
    () =>
      context.request.post(new URL("/api/e2e-seed", base).href, {
        data: {
          role,
          paid: plan === "paid",
          ownSlug: own || "",
          activity: Boolean(activity),
          attention: Boolean(attention),
          engagement: Boolean(engagement),
        },
        headers: { origin: base, "content-type": "application/json" },
      }),
    { retries: 2, label: `seed ${role || "parent"}` },
  );
  if (!res.ok()) {
    throw new Error(`seed ${role || "parent"} ${res.status()} ${(await res.text()).slice(0, 200)}`);
  }
  return res;
}

/**
 * A desk redirect can abort the next document, and a busy preview can leave
 * that document waiting. Still require DOMContentLoaded. Retry only after
 * an abort or a timeout, and only stop the old load once it has already failed.
 */
async function gotoSettled(page, url) {
  let targetPath = "";
  try {
    targetPath = new URL(url).pathname;
  } catch {
    targetPath = "";
  }
  const landed = () => {
    try {
      return Boolean(targetPath) && new URL(page.url()).pathname === targetPath;
    } catch {
      return false;
    }
  };
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      return await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    } catch (err) {
      if (landed()) return null;
      const message = err instanceof Error ? err.message : String(err);
      const retryable = /interrupted|ERR_ABORTED|ECONNRESET|Timeout/i.test(message);
      if (!retryable || attempt === 2) throw err;
      await page.evaluate(() => window.stop()).catch(() => {});
    }
  }
  return null;
}

/**
 * WebKit drops Secure `__Host-` cookies on http://127.0.0.1. Copy the session
 * token into the loopback preview cookie the server accepts for this fixture.
 */
async function pinWebkitE2eSession(context, base, response) {
  const headers = response
    .headersArray()
    .filter((header) => header.name.toLowerCase() === "set-cookie");
  const cookies = [];
  for (const header of headers) {
    const pair = header.value.split(";")[0] ?? "";
    const eq = pair.indexOf("=");
    if (eq < 1) continue;
    const name = pair.slice(0, eq).trim();
    if (!name.includes("session_token")) continue;
    let value = pair.slice(eq + 1).trim();
    try {
      value = decodeURIComponent(value);
    } catch {
      /* keep the raw value */
    }
    cookies.push({
      name: "kidease.e2e_session",
      value,
      url: base,
      httpOnly: true,
      secure: false,
      sameSite: "Lax",
    });
  }
  if (cookies.length === 0) throw new Error("seed did not set a session cookie");
  await context.addCookies(cookies);
}

function bareSmokePath(url) {
  const path = new URL(url).pathname.replace(/\/$/, "") || "/";
  if (path === "/fr") return "/";
  if (path.startsWith("/fr/")) return path.slice(3) || "/";
  return path;
}

async function pageIsDesk(page) {
  return page.evaluate(() => document.documentElement.dataset.desk === "1").catch(() => false);
}

/** Desk Menu is a tab (or /menu itself). Marketing pages still open the drawer. */
async function openAppMenu(page) {
  if (bareSmokePath(page.url()) === "/menu") {
    await page
      .locator('main[data-ke="app-menu"]')
      .waitFor({ state: "visible", timeout: timeoutMs });
    return;
  }
  if (await onWebsiteHeader(page)) {
    await openHeaderMenu(page);
    await followPillToMenu(page);
    return;
  }
  const tab = page
    .locator("[data-ke='app-tab-bar'] a[href$='/menu'], [data-ke='app-tab-bar'] a[href*='/menu?']")
    .first();
  if (await tab.isVisible().catch(() => false)) {
    await Promise.all([
      page.waitForURL((url) => bareSmokePath(url.href) === "/menu", { timeout: timeoutMs }),
      tab.click({ timeout: timeoutMs }),
    ]);
  } else {
    const prefix = new URL(page.url()).pathname.startsWith("/fr") ? "/fr" : "";
    await page.goto(new URL(`${prefix}/menu`, page.url()).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
  }
  await page.locator('main[data-ke="app-menu"]').waitFor({ state: "visible", timeout: timeoutMs });
}

async function openWebsiteMenu(page) {
  if (await pageIsDesk(page)) {
    await openAppMenu(page);
    return '[data-ke="app-menu"]';
  }
  // Every website page draws the pill (after hydration); elsewhere fall back to a page with the drawer.
  const trigger = page.locator(HEADER_MENU_SELECTOR).first();
  if (!(await onWebsiteHeader(page)) && !(await trigger.isVisible().catch(() => false))) {
    const prefix = new URL(page.url()).pathname.startsWith("/fr") ? "/fr" : "";
    await page.goto(new URL(`${prefix}/about`, page.url()).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
  }
  return openHeaderMenu(page);
}

/**
 * Opens the header menu that is really on screen and returns the selector of its open list:
 * the menu pill's list on the website (1024px and wider with a mouse), the nav drawer on
 * phones and tablets.
 */
async function openHeaderMenu(page) {
  const pill = await onWebsiteHeader(page);
  const selector = pill ? ACCOUNT_PILL_SELECTOR : HEADER_MENU_SELECTOR;
  const root = pill ? ACCOUNT_MENU_ROOT : "#ke-nav-drawer";
  const menu = page.locator(`${selector}:visible`).first();
  await menu.waitFor({ state: "visible", timeout: timeoutMs });
  const list = page.locator(root);
  // Both controls are links to /menu. A click before hydration follows the link instead.
  await page.waitForFunction(
    (sel) => {
      const element = [...document.querySelectorAll(sel)].find(
        (node) => node.getClientRects().length > 0,
      );
      const key = element && Object.keys(element).find((name) => name.startsWith("__reactProps$"));
      return Boolean(key && typeof element[key]?.onClick === "function");
    },
    selector,
    { timeout: timeoutMs },
  );
  let lastError = null;
  for (let attempt = 0; attempt < 8; attempt += 1) {
    if (await list.isVisible().catch(() => false)) return root;
    try {
      // A layout pass can leave the trigger without a box. Force still throws then.
      await menu.click({ force: true, timeout: 2000 });
    } catch (error) {
      lastError = error;
      await page.waitForTimeout(250);
      continue;
    }
    if (
      await list
        .waitFor({ state: "visible", timeout: 1500 })
        .then(() => true)
        .catch(() => false)
    )
      return root;
  }
  if (lastError) throw lastError;
  await list.waitFor({ timeout: timeoutMs });
  return root;
}

async function checkWebsiteHeader(page, role) {
  const actual = await page
    .locator(
      'header.ke-site-header :is(a, button, input, select, summary, [tabindex]):visible, [data-ke="app-tab"]:visible',
    )
    .evaluateAll((items) =>
      items.map((item) => item.dataset.nav ?? item.dataset.ke ?? item.tagName),
    );
  const daycare = role === "daycare";
  const expected = [
    "header-logo",
    role === "guest" ? "list-your-daycare" : "notification-bell",
    "desk-menu-button",
    ...(daycare
      ? ["SUMMARY", "desk-work-search", "today", "calendar", "listings", "messages"]
      : []),
  ];
  record(`website-header-${role}`, actual.join(",") === expected.join(","), {
    note: `${new URL(page.url()).pathname}: ${actual.join(",")}`,
  });
}

async function accountMenuRows(page) {
  return page
    .locator(`${ACCOUNT_MENU_ROOT} [data-nav]:visible`)
    .evaluateAll((rows) => rows.map((row) => row.getAttribute("data-nav")));
}

/**
 * The menu pill's list is short. Everything else (Upgrade, Plans, Children) is on the full
 * Menu, which is where the pill itself links. Close the list and follow that link.
 */
async function followPillToMenu(page) {
  const pill = page.locator(`${ACCOUNT_PILL_SELECTOR}:visible`).first();
  const href = await pill.getAttribute("href", { timeout: timeoutMs });
  if (!href) throw new Error("The menu pill has no link to the full Menu");
  await page.keyboard.press("Escape");
  await page.goto(new URL(href, page.url()).href, {
    waitUntil: "domcontentloaded",
    timeout: timeoutMs,
  });
  await page.locator('main[data-ke="app-menu"]').waitFor({ state: "visible", timeout: timeoutMs });
}

/** Role chrome can remount the drawer link once. Re-open and click again. The checkout assertion stays. */
async function clickDrawerUpgrade(page) {
  const clickMenuUpgrade = async () => {
    const link = page.locator('[data-ke="app-menu"] [data-nav="upgrade"]');
    await link.waitFor({ state: "visible", timeout: timeoutMs });
    await link.click({ timeout: timeoutMs });
  };
  if ((await pageIsDesk(page)) || bareSmokePath(page.url()) === "/menu") {
    await openAppMenu(page);
    await clickMenuUpgrade();
    return;
  }
  const link = page.locator('#ke-nav-drawer [data-nav="upgrade"]');
  let lastError = null;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    const root = await openWebsiteMenu(page);
    if (root === ACCOUNT_MENU_ROOT) {
      await followPillToMenu(page);
      await clickMenuUpgrade();
      return;
    }
    await openAccountGroup(page, "#ke-nav-drawer");
    try {
      await link.waitFor({ state: "visible", timeout: 8000 });
      await link.click({ timeout: 8000 });
      return;
    } catch (error) {
      lastError = error;
    }
  }
  throw lastError;
}

async function roleNavText(page) {
  const nav = page.locator('[data-ke="role-nav"]:visible');
  const count = await nav.count();
  const parts = [];
  for (let i = 0; i < count; i += 1) {
    parts.push(
      await nav
        .nth(i)
        .innerText()
        .catch(() => ""),
    );
  }
  return parts.join("\n");
}

function mentions(text, phrases) {
  const lower = text.toLowerCase();
  return phrases.filter((phrase) => lower.includes(phrase.toLowerCase()));
}

async function waitUntilEditClosed(page) {
  await page.waitForFunction(() => !new URL(location.href).searchParams.has("edit"), {
    timeout: timeoutMs,
  });
}

async function appBarText(page, href) {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto(href, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  const bar = page.locator('[data-ke="app-tab-bar"]');
  await bar.waitFor({ state: "visible", timeout: timeoutMs });
  return ((await bar.innerText()) || "").replace(/\s+/g, " ").trim();
}

async function openAccountGroup(page, root) {
  const link = page.locator(`${root} [data-nav="upgrade"]`);
  if (
    await link
      .first()
      .isVisible()
      .catch(() => false)
  )
    return;
  const summary = page.locator(`${root} summary`).filter({ hasText: /^Account$/ });
  if ((await summary.count()) > 0)
    await summary
      .first()
      .click()
      .catch(() => {});
}

async function upgradePlaces(page) {
  const header = (
    (await page
      .locator('header [data-ke="role-nav"] [data-nav="upgrade"]')
      .innerText({ timeout: 3000 })
      .catch(() => "")) || ""
  ).trim();
  const panel = "";
  let drawer = "";
  const menu = page.locator(`${HEADER_MENU_SELECTOR}:visible`).first();
  const desk = (await pageIsDesk(page)) || bareSmokePath(page.url()) === "/menu";
  if (desk || (await onWebsiteHeader(page))) {
    const back = page.url();
    await openAppMenu(page);
    const row = page.locator('[data-ke="app-menu"] [data-nav="upgrade"]');
    drawer = ((await row.innerText({ timeout: 3000 }).catch(() => "")) || "")
      .replace(/\s+/g, " ")
      .trim();
    if (bareSmokePath(back) !== "/menu") {
      await page.goto(back, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    }
  } else if (await menu.isVisible().catch(() => false)) {
    await openHeaderMenu(page);
    await openAccountGroup(page, "#ke-nav-drawer");
    const row = page.locator('#ke-nav-drawer [data-nav="upgrade"]');
    await row.waitFor({ timeout: 8000 }).catch(() => {});
    drawer = ((await row.innerText({ timeout: 3000 }).catch(() => "")) || "")
      .replace(/\s+/g, " ")
      .trim();
    await page.keyboard.press("Escape");
  }
  return { header, panel, drawer };
}

async function shot(page, name, width, content) {
  await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
  // Channel is chosen once at document load. Reload so 390px shots use the app bar.
  await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs }).catch(() => {});
  const ready =
    width < 1024 ? page.locator('[data-ke="app-tab-bar"]') : page.locator(VISIBLE_HEADER_MENU);
  await ready
    .first()
    .waitFor({ timeout: timeoutMs })
    .catch(() => {});
  if (content)
    await page
      .locator(content)
      .first()
      .waitFor({ timeout: timeoutMs })
      .catch(() => {});
  const dir = join(dirname(outDir), "shots");
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `${name}.png`), fullPage: false }).catch(() => {});
}

async function captureCentreLeadWorkerView(page, base, locale) {
  const dir = join(dirname(outDir), "shots");
  mkdirSync(dir, { recursive: true });
  const path = locale === "fr" ? "/fr/provider/leads" : "/provider/leads";
  const title = locale === "fr" ? "Familles de votre centre" : "Families at your centre";
  const offBody =
    locale === "fr"
      ? "Cette page est fermée. Vos messages, visites et listes d’attente fonctionnent encore."
      : "This page is turned off. Your messages, tours, and waitlist still work.";
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    await page.goto(new URL(path, base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page
      .getByRole("heading", { level: 1, name: title, exact: true })
      .waitFor({ timeout: timeoutMs });
    await page.getByText(offBody, { exact: true }).waitFor({ timeout: timeoutMs });
    // Static off-page content can precede hydration and the seeded session.
    await page.locator('[data-ke="app-tab-bar"]').waitFor({ timeout: timeoutMs });
    await page
      .locator('[data-ke="header-avatar"]')
      .getByText("ED", { exact: true })
      .waitFor({ timeout: timeoutMs });
    await page
      .locator('[data-ke="desk-switcher-slot"]')
      .waitFor({ state: "detached", timeout: timeoutMs });
    await page
      .locator('header [data-ke="book-a-tour"]')
      .waitFor({ state: "detached", timeout: timeoutMs });
    if (width === 1280)
      await page
        .locator('[data-ke="app-tab-bar"] [data-nav="today"]')
        .waitFor({ timeout: timeoutMs });
    if (!(await pageIsQuiet(page)))
      throw new Error("Tracker capture did not reach the default-off synthetic view");
    await page.screenshot({
      path: join(dir, `tracker-worker-${locale}-${width}.png`),
      fullPage: false,
    });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

async function searchSmokeSnapshot(page) {
  return page.evaluate(() => {
    const visible = (node) => {
      const box = node.getBoundingClientRect();
      const style = getComputedStyle(node);
      return (
        box.width > 0 && box.height > 0 && style.display !== "none" && style.visibility !== "hidden"
      );
    };
    const coverage = [...document.querySelectorAll('[data-ke="search-coverage"]')].find(visible);
    const cards = [...document.querySelectorAll("[data-slug]")].filter(visible);
    const anchors = [
      ...document.querySelectorAll('a[href*="/daycare/"]:not([href*="/daycare/city"])'),
    ];
    const first = anchors[0];
    const firstBox = first?.getBoundingClientRect();
    const countNode = document.querySelector('[data-ke="search-count"]');
    const loading = Boolean(countNode?.querySelector(".ke-skel"));
    return {
      count: (countNode?.textContent || "").replace(/\s+/g, " ").trim(),
      coverage: coverage?.getAttribute("data-coverage") || (loading ? "pending" : "complete"),
      warning: (coverage?.querySelector("span")?.textContent || "")
        .replace(/\s+/g, " ")
        .trim()
        .slice(0, 240),
      cards: cards.length,
      seededLiveCard: cards.some((card) => card.getAttribute("data-slug") === "e2e-centre"),
      phase: loading ? "loading" : cards.length ? "results" : "empty",
      viewport: { width: innerWidth, height: innerHeight, scrollY },
      mobileVariantPresent: Boolean(document.querySelector('[data-ke="msv2-split"]')),
      links: { total: anchors.length, visible: anchors.filter(visible).length },
      firstLink: first
        ? {
            path: (first.getAttribute("href") || "").split(/[?#]/)[0].slice(0, 160),
            visible: visible(first),
            width: firstBox.width,
            height: firstBox.height,
            mobile: Boolean(first.closest('[data-ke="msv2-split"]')),
          }
        : null,
    };
  });
}

function positiveLiveSearchCount(snapshot) {
  const licensed = /\b[1-9]\d*\s+licensed centres?\b/i.test(snapshot.count);
  const atLeast = /\bAt least [1-9]\d*\s+licensed centres?\b/i.test(snapshot.count);
  if (snapshot.coverage === "complete") return licensed && !atLeast;
  if (!snapshot.warning || !snapshot.seededLiveCard) return false;
  if (snapshot.coverage === "partial") return atLeast;
  return (
    snapshot.coverage === "unverified" &&
    /\b[1-9]\d*\s+listings? available to view\b/i.test(snapshot.count)
  );
}

async function roleListingFromSearch(page, waitMs = timeoutMs) {
  // Responsive variants keep hidden copies in the DOM. Select a visible link
  // before taking the first match, preserving the requirement for a real card.
  const listing = page.locator('a[href*="/daycare/"]:not([href*="/daycare/city"]):visible').first();
  const requests = [];
  const origin = new URL(page.url()).origin;
  const onResponse = (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && url.pathname.startsWith("/_serverFn/")) {
      requests.push({
        path: url.pathname,
        method: response.request().method(),
        status: response.status(),
      });
      if (requests.length > 12) requests.shift();
    }
  };
  page.on("response", onResponse);
  let retried = false;
  try {
    // Capture the visible match before collecting diagnostics: a background
    // refresh can replace the results between separate visibility/href reads.
    let href = (await listing.getAttribute("href", { timeout: waitMs }).catch(() => "")) || "";
    const before = await searchSmokeSnapshot(page);
    if (!href && ["partial", "unverified", "error"].includes(before.coverage)) {
      // One user-visible search recovery only; never reload or bypass the UI.
      const retry = page
        .locator(".ke-search-results")
        .getByRole("button", { name: /^(Retry|Réessayer)$/ })
        .first();
      if (
        (await retry.isVisible().catch(() => false)) &&
        (await retry.isEnabled().catch(() => false))
      ) {
        await retry.click({ timeout: 5000 });
        retried = true;
        href = (await listing.getAttribute("href", { timeout: waitMs }).catch(() => "")) || "";
      }
    }
    return {
      href,
      diagnostics: { before, after: await searchSmokeSnapshot(page), retried, requests },
    };
  } finally {
    page.off("response", onResponse);
  }
}

async function runRoleListingDiscoveryRegression(browser) {
  const page = await browser.newPage();
  try {
    await page.route("**/*", (route) => route.abort());
    for (const width of [390, 1280]) {
      await page.setViewportSize({ width, height: 900 });
      await page.setContent(`<style>
        .desktop { display:none }
        @media(min-width:768px) { .mobile { display:none } .desktop { display:block } }
      </style>
      <div data-ke="search-count">2 listings available to view</div>
      <div class="mobile" data-ke="msv2-split"><article data-slug="fixture-mobile"><a href="/daycare/fixture-mobile">Mobile listing</a></article></div>
      <div class="desktop ke-search-results"><article data-slug="fixture-desktop"><a href="/daycare/fixture-desktop">Desktop listing</a></article></div>`);
      const found = await roleListingFromSearch(page, 300);
      const expected = width < 768 ? "/daycare/fixture-mobile" : "/daycare/fixture-desktop";
      record(
        `role-search-visible-copy-${width}`,
        found.href === expected && !found.diagnostics.retried,
        { search: found.diagnostics },
      );
    }
    for (const state of ["hidden", "empty", "loading"]) {
      await page.setContent(
        `<div data-ke="search-count">${state === "loading" ? '<span class="ke-skel">Loading centres…</span>' : "0 listings available to view"}</div>${state === "hidden" ? '<div hidden><article data-slug="fixture-hidden"><a href="/daycare/fixture-hidden">Hidden listing</a></article></div>' : ""}`,
      );
      const found = await roleListingFromSearch(page, 150);
      record(
        `role-search-rejects-${state}`,
        found.href === "" &&
          !found.diagnostics.retried &&
          (state !== "loading" || found.diagnostics.after.coverage === "pending"),
        { search: found.diagnostics },
      );
    }
    await page.setContent(
      '<div data-ke="search-count"><span class="ke-skel">Loading centres…</span></div>',
    );
    await page.evaluate(() =>
      setTimeout(() => {
        document.body.innerHTML =
          '<div data-ke="search-count">1 listing available to view</div><article data-slug="fixture-loaded"><a href="/daycare/fixture-loaded">Loaded listing</a></article>';
      }, 50),
    );
    const loaded = await roleListingFromSearch(page, 500);
    record(
      "role-search-waits-for-visible-result",
      loaded.href === "/daycare/fixture-loaded" && !loaded.diagnostics.retried,
      { search: loaded.diagnostics },
    );
    await page.setContent(
      '<div data-ke="search-count">1 listing available to view</div><article data-slug="fixture-before-refresh"><a href="/daycare/fixture-before-refresh">Visible listing</a></article>',
    );
    const evaluate = page.evaluate.bind(page);
    let refreshed = false;
    // Reproduce a UI refresh between the diagnostic and the later href read
    // used by the former helper, without changing its positive requirement.
    page.evaluate = async (...parameters) => {
      const result = await evaluate(...parameters);
      if (!refreshed) {
        refreshed = true;
        await evaluate(() => {
          document.body.innerHTML =
            '<div data-ke="search-count"><span class="ke-skel">Loading centres…</span></div>';
        });
      }
      return result;
    };
    try {
      const captured = await roleListingFromSearch(page, 300);
      record(
        "role-search-captures-visible-link-before-refresh",
        captured.href === "/daycare/fixture-before-refresh" &&
          captured.diagnostics.before.cards === 1 &&
          captured.diagnostics.after.coverage === "pending" &&
          !captured.diagnostics.retried,
        { search: captured.diagnostics },
      );
    } finally {
      page.evaluate = evaluate;
    }
  } finally {
    await page.close();
  }
}

async function runRoleFixture(page, base) {
  const context = page.context();
  try {
    await page.setViewportSize({ width: 1512, height: 900 });
    await page.goto(new URL("/about", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    // At 1512 with a mouse, the website uses one header with the menu pill, no drawer button
    // (Kyle, 4 Dec 2026). The pill's list must open and show a visitor's rows.
    if ((await openHeaderMenu(page)) !== ACCOUNT_MENU_ROOT)
      throw new Error("Desktop did not open the account menu");
    await checkWebsiteHeader(page, "guest");
    const guestRows = await accountMenuRows(page);
    record(
      "guest-account-menu",
      guestRows.join(",") === "sign-in,create-account,claim,help,language",
      { note: guestRows.join(",") },
    );
    let guestNav = await page.locator(ACCOUNT_MENU_ROOT).innerText();
    let guestPricing = await page.locator('[data-ke="optional-upgrades"]').count();
    const guestFooterLink = page.locator('footer a[href="/plans"]');
    const guestFooterPlans = await guestFooterLink.count();
    const guestFooterLabel = (
      (await guestFooterLink
        .first()
        .innerText()
        .catch(() => "")) || ""
    )
      .replace(/\s+/g, " ")
      .trim();

    await page.keyboard.press("Escape");
    // Check Plans in the tablet drawer and desktop footer.
    await page.setViewportSize({ width: 1023, height: 900 });
    await page.goto(new URL("/about", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    if ((await openHeaderMenu(page)) !== "#ke-nav-drawer")
      throw new Error("1023px did not open the nav drawer");
    await page
      .locator('#ke-nav-drawer [data-ke="role-nav"][data-role="guest"]')
      .waitFor({ timeout: timeoutMs });
    for (let i = 0; i < 8; i += 1) {
      const summary = page.locator("#ke-nav-drawer details:not([open]) > summary").first();
      if (!(await summary.isVisible().catch(() => false))) break;
      await summary.click().catch(() => {});
    }
    guestNav = `${guestNav}\n${await page.locator("#ke-nav-drawer").innerText()}`;
    guestPricing += await page.locator('[data-ke="optional-upgrades"]').count();
    const guestPlanLink = page.locator('#ke-nav-drawer a[href="/plans"]');
    const guestPlans = await guestPlanLink.count();
    const guestPlanLabel = (
      (await guestPlanLink
        .first()
        .innerText({ timeout: 3000 })
        .catch(() => "")) || ""
    )
      .replace(/\s+/g, " ")
      .trim();
    await page.setViewportSize({ width: 1280, height: 900 });
    record("guest-no-pricing", guestPricing === 0, { note: `pricing blocks ${guestPricing}` });
    // Preview forces SUBSCRIPTIONS_ENABLED=1. Production and a default dev server leave it off.
    const plansHidden = guestPlans === 0 && guestFooterPlans === 0;
    const plansShown =
      guestPlans > 0 &&
      guestFooterPlans > 0 &&
      /^plans$/i.test(guestPlanLabel) &&
      /^plans$/i.test(guestFooterLabel);
    record("guest-plans-links", plansHidden || plansShown, {
      note: plansHidden
        ? "hidden while subscriptions are off"
        : `nav=${guestPlans}:${guestPlanLabel} footer=${guestFooterPlans}:${guestFooterLabel}`,
    });
    const plansResp = await page.goto(new URL("/plans", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    if (plansHidden) {
      await page
        .waitForURL(
          (url) => {
            const path = new URL(url).pathname.replace(/\/$/, "") || "/";
            return path === "/" || path === "/fr";
          },
          { timeout: timeoutMs },
        )
        .catch(() => {});
    } else {
      await page
        .locator("[data-ke='plans-page']")
        .first()
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
    }
    const plansPath = new URL(page.url()).pathname.replace(/\/$/, "") || "/";
    const plansPage = await page.locator("[data-ke='plans-page']").count();
    const redirectedHome = (plansPath === "/" || plansPath === "/fr") && plansPage === 0;
    const catalogue = plansPath === "/plans" && plansPage > 0;
    record(
      "plans-follows-flag",
      (plansResp?.status() ?? 0) < 500 &&
        ((plansHidden && redirectedHome) || (!plansHidden && catalogue)),
      {
        note: `${plansHidden ? "off" : "on"} ${plansPath}`,
        status: plansResp?.status() ?? 0,
      },
    );
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await shot(page, "guest-desktop", 1280, "h1:visible");
    await page.keyboard.press("Escape");
    await openAppMenu(page);
    const appMenu = page.locator('main[data-ke="app-menu"]');
    guestNav = `${guestNav}\n${await appMenu.innerText()}`;
    await page.screenshot({
      path: join(dirname(outDir), "shots", "guest-menu.png"),
      fullPage: false,
    });
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await shot(page, "guest-390", 390, "h1:visible");
    const guestClaim = await page.locator('a[href="/claim"]').count();
    const guestOk =
      /sign in/i.test(guestNav) &&
      guestClaim > 0 &&
      !/i'm a parent/i.test(guestNav) &&
      !/i'm a daycare/i.test(guestNav) &&
      !/requests & tours/i.test(guestNav);
    record("menu-guest", guestOk, { note: guestOk ? "guest" : guestNav.slice(0, 180) });
    const guestBar = await appBarText(page, new URL("/", base).href);
    // A visitor has Explore, Saved, Profile. Tours and Messages never show before
    // sign-in (Kyle, 3 Dec 2026).
    const guestOrder =
      guestBar.indexOf("Explore") >= 0 &&
      guestBar.indexOf("Saved") > guestBar.indexOf("Explore") &&
      guestBar.indexOf("Profile") > guestBar.indexOf("Saved");
    record(
      "bottom-bar-guest",
      /\bExplore\b/.test(guestBar) &&
        /\bSaved\b/.test(guestBar) &&
        !/\bTours\b/.test(guestBar) &&
        !/\bMessages\b/.test(guestBar) &&
        /\bProfile\b/.test(guestBar) &&
        // Sign in, For daycares and Help live under Profile (approved draft, 2 Dec 2026).
        !/\bFor daycares\b/.test(guestBar) &&
        !/\bSign in\b/.test(guestBar) &&
        guestOrder &&
        !/\bMenu\b/.test(guestBar) &&
        !/\bHome\b/.test(guestBar) &&
        !/I'm a parent/i.test(guestBar),
      { note: guestBar },
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    await setFixture(context, base, { role: "parent" });
    const parentWrong = await page.goto(new URL("/provider", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page
      .waitForURL(
        (url) => {
          const path = new URL(url).pathname.replace(/\/$/, "") || "/";
          return path === "/" || path === "/fr";
        },
        { timeout: timeoutMs },
      )
      .catch(() => {});
    const parentExplorePath = new URL(page.url()).pathname.replace(/\/$/, "") || "/";
    const parentExplore = parentExplorePath === "/" || parentExplorePath === "/fr";
    record("redirect-parent-from-daycare", parentExplore, {
      note: page.url(),
      status: parentWrong?.status() ?? 0,
    });
    await page
      .locator('[data-ke="parent-explore-hello"]:visible, h1:visible')
      .first()
      .waitFor({ timeout: timeoutMs });
    const parentCardNew = await page.locator('[data-ke="upgrade-card"]').count();
    record("parent-card-new", parentCardNew === 0, { note: `cards ${parentCardNew}` });
    await page.setViewportSize({ width: 390, height: 844 });
    const compareResp = await page.goto(
      new URL("/compare?slugs=a-a-daycare-centre-1288", base).href,
      { waitUntil: "domcontentloaded", timeout: timeoutMs },
    );
    await page
      .locator("[data-ke='compare-page']")
      .waitFor({ timeout: timeoutMs })
      .catch(() => {});
    const compareText = await page.locator("body").innerText();
    const compareUp = (compareResp?.status() ?? 0) < 500 && /compare centres/i.test(compareText);
    const named = /a & a daycare/i.test(compareText);
    const guardShown = /not accepting online requests yet|request a spot/i.test(compareText);
    record("multi-apply-compare", compareUp && (!named || guardShown), {
      note: named ? (guardShown ? "guard" : compareText.slice(0, 160)) : "compare page",
      status: compareResp?.status() ?? 0,
    });
    if (await page.locator("[data-ke='multi-apply']").count()) {
      await shot(page, "multi-apply-390", 390, "[data-ke='multi-apply']");
    }
    await page.setViewportSize({ width: 1280, height: 900 });
    await gotoSettled(page, new URL("/parent", base).href);
    await page.locator('[data-ke="parent-home"][data-settled="1"]').waitFor({ timeout: timeoutMs });
    await shot(page, "parent-new", 1280, '[data-ke="parent-home"]');
    await shot(page, "parent-390", 390, '[data-ke="parent-home"]');
    await page.setViewportSize({ width: 1280, height: 900 });
    await shot(page, "parent-desktop", 1280, '[data-ke="parent-home"]');
    await openAppMenu(page);
    const parentMenu = await page.locator('main[data-ke="app-menu"]').innerText();
    const parentBarNow = await page.locator('[data-ke="app-tab-bar"]').innerText();
    const parentNav = `${parentBarNow}\n${parentMenu}`;
    await page.goto(new URL("/parent", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const parentCross = mentions(parentNav, [
      "My listing",
      "Enquiries",
      "I'm a daycare",
      "Get more with Pro",
    ]);
    const parentPlaces = await upgradePlaces(page);
    const parentChrome = await page.locator("body").innerText();
    const parentSignIn = /parent sign in|daycare sign in/i.test(parentChrome);
    const subscriptionsOff = plansHidden;
    const parentUpgradeOk = subscriptionsOff
      ? parentPlaces.header === "" && parentPlaces.panel === "" && parentPlaces.drawer === ""
      : parentPlaces.drawer === "Upgrade";
    record(
      "menu-parent",
      parentExplore &&
        parentCross.length === 0 &&
        /explore/i.test(parentNav) &&
        !parentSignIn &&
        parentUpgradeOk,
      {
        note: parentSignIn ? "sign-in leak" : parentCross.join(",") || JSON.stringify(parentPlaces),
      },
    );
    const parentBar = await appBarText(page, new URL("/parent", base).href);
    record(
      "bottom-bar-parent",
      parentBar.indexOf("Explore") >= 0 &&
        parentBar.indexOf("Saved") > parentBar.indexOf("Explore") &&
        parentBar.indexOf("Tours") > parentBar.indexOf("Saved") &&
        parentBar.indexOf("Messages") > parentBar.indexOf("Tours") &&
        /Messages[\s\S]*\b(Me|Profile)\b/.test(parentBar) &&
        /\bSaved\b/.test(parentBar) &&
        /\bTours\b/.test(parentBar) &&
        /\bMessages\b/.test(parentBar) &&
        // The last tab reads "Profile" under 900px (approved mock-up, 3 Dec 2026) and "Me" on wider screens.
        /\b(Me|Profile)\b/.test(parentBar) &&
        !/\bUpgrade\b/.test(parentBar) &&
        !/\bMy plan\b/.test(parentBar) &&
        !/\bSubscription\b/.test(parentBar) &&
        !/\bDesk\b/.test(parentBar) &&
        !/\bEnquiries\b/.test(parentBar) &&
        !/\bEnrolled\b/.test(parentBar),
      { note: parentBar },
    );
    const parentAvatar = await page.locator('[data-ke="header-avatar"]').count();
    record("bottom-bar-avatar", parentAvatar > 0, { note: `avatars ${parentAvatar}` });

    await page.setViewportSize({ width: 1512, height: 900 });
    await setFixture(context, base, { role: "provider", engagement: true });
    await setFixture(context, base, { role: "parent", attention: true });
    await page.goto(new URL("/parent", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page
      .locator('[data-ke="parent-home"]')
      .waitFor({ timeout: timeoutMs })
      .catch(() => {});
    const root = await openHeaderMenu(page);
    if (root !== ACCOUNT_MENU_ROOT) throw new Error("Desktop did not open the parent account menu");
    await checkWebsiteHeader(page, "parent");
    const rows = await accountMenuRows(page);
    const badgeFor = (row) =>
      page.locator(`${root} [data-nav="${row}"] [data-ke="account-menu-count"]`);
    const counts = await Promise.all(
      ["messages", "tours"].map(async (row) => {
        const badge = badgeFor(row);
        await badge.waitFor({ timeout: timeoutMs });
        return (await badge.innerText()).trim();
      }),
    );
    const pillDot = await page
      .locator(`${ACCOUNT_PILL_SELECTOR} [data-ke="account-pill-dot"]`)
      .isVisible();
    await page.keyboard.press("Escape");
    const headerAvatar = await page
      .locator(`${ACCOUNT_PILL_SELECTOR} [data-ke="header-avatar"]`)
      .count();
    const switcher = await page.locator('header [data-ke="desk-work-header"]:visible').count();
    const oldSidebar = await page.locator('[data-ke="desk-desktop-nav"]').count();
    const hiddenTabs = !(await page.locator('[data-ke="app-tab-bar"]').isVisible());
    const homeHref = await page
      .locator('header [data-ke="header-logo"]:visible')
      .getAttribute("href");
    record(
      "nav-desktop-shell",
      headerAvatar === 1 &&
        switcher === 0 &&
        oldSidebar === 0 &&
        hiddenTabs &&
        pillDot &&
        homeHref === "/" &&
        counts.every((count) => /^(\d+|99\+)$/.test(count)),
      {
        note: `avatar=${headerAvatar} switcher=${switcher} sidebar=${oldSidebar} hiddenTabs=${hiddenTabs} dot=${pillDot} home=${homeHref} counts=${counts}`,
      },
    );
    record(
      "sidebar-parent",
      oldSidebar === 0 &&
        rows.join(",") === "messages,tours,saved,profile,account,claim,help,sign-out",
      { note: rows.join(",") },
    );
    const parentDeskQuiet = await pageIsQuiet(page);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs }).catch(() => {});
    const phoneMenuButton = page.locator(HEADER_MENU_SELECTOR);
    const oldHeaderMenu = await phoneMenuButton.isVisible().catch(() => false);
    const meTab = await page
      .locator("[data-ke='app-tab-bar']")
      .getByRole("link", { name: /^(Me|Moi|Profile|Profil)$/ })
      .isVisible()
      .catch(() => false);
    const tabPinned = await page
      .locator("[data-ke='app-tab-bar']")
      .evaluate((bar) => {
        const box = bar.getBoundingClientRect();
        return box.height > 40 && box.bottom >= window.innerHeight - 8;
      })
      .catch(() => false);
    const requestsBadge = page.locator(
      '[data-ke="app-tab-bar"] [data-nav="bookings"] [data-ke="count-badge"]',
    );
    await requestsBadge.waitFor({ timeout: timeoutMs }).catch(() => {});
    const drawerBadge = ((await requestsBadge.innerText().catch(() => "")) || "").trim();
    await page.goto(new URL("/menu", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const upgradeRow = page.locator('[data-ke="app-menu"] [data-nav="upgrade"]');
    const childrenRow = page.locator('[data-ke="app-menu"] [data-nav="children"]');
    const accountRow = page.locator('[data-ke="app-menu"] [data-nav="account"]');
    await childrenRow.waitFor({ timeout: timeoutMs }).catch(() => {});
    const drawerUpgrade = await upgradeRow.count();
    const phoneSwitcher = await page.locator('[data-ke="desk-switcher"]').count();
    const phoneUpgradeOk = subscriptionsOff ? drawerUpgrade === 0 : drawerUpgrade > 0;
    record(
      "nav-phone-shell",
      !oldHeaderMenu &&
        meTab &&
        tabPinned &&
        phoneUpgradeOk &&
        (await childrenRow.count()) > 0 &&
        (await accountRow.count()) > 0 &&
        phoneSwitcher === 0 &&
        /^(\d+|99\+)$/.test(drawerBadge),
      {
        note: `${subscriptionsOff ? "subscriptions-off" : "subscriptions-on"} oldMenu=${oldHeaderMenu} me=${meTab} pinned=${tabPinned} upgrade=${drawerUpgrade} children=${await childrenRow.count()} account=${await accountRow.count()} switcher=${phoneSwitcher} badge=${drawerBadge}`,
      },
    );
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(new URL("/account?tab=profile&section=delete", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const deleteConfirm = page.locator('[data-ke="account-delete"] [data-ke="delete-confirm"]');
    await deleteConfirm.waitFor({ timeout: timeoutMs }).catch(() => {});
    const deleteOnAccount = await deleteConfirm.count();
    await page.goto(new URL("/parent", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page.locator('[data-ke="parent-home"]').waitFor({ timeout: timeoutMs });
    const sidebarOnParent = await page.locator('[data-ke="desk-desktop-nav"]').count();
    const deleteConfirmOnHome = await page
      .locator('[data-ke="parent-home"] [data-ke="delete-confirm"]')
      .count();
    record(
      "delete-account-on-account",
      deleteOnAccount > 0 && deleteConfirmOnHome === 0 && sidebarOnParent === 0,
      {
        note: `account=${deleteOnAccount} confirmOnHome=${deleteConfirmOnHome} sidebar=${sidebarOnParent}`,
      },
    );

    await page.goto(new URL("/account?tab=profile&section=profile&desk=parent", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const photoSignIn = await page.getByRole("link", { name: /sign in to add a photo/i }).count();
    const openProfileEdit = page.locator('[data-ke="profile-edit"]');
    await openProfileEdit.click();
    await page.locator('[data-ke="profile-edit-about"]').click();
    const bioBox = page.locator("textarea");
    await bioBox.waitFor({ timeout: timeoutMs });
    const bio = `Saved ${Date.now()}`;
    await bioBox.fill(bio);
    const saved = page.waitForResponse(
      (res) => res.request().method() === "POST" && res.url().includes("/_serverFn/") && res.ok(),
      { timeout: timeoutMs },
    );
    await page.locator('[data-ke="account-save-details"]').click();
    await saved;
    await waitUntilEditClosed(page);
    await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs });
    await openProfileEdit.click();
    await page.locator('[data-ke="profile-edit-about"]').click();
    await bioBox.waitFor({ timeout: timeoutMs });
    // Contact details load asynchronously after the editor becomes visible.
    await page
      .waitForFunction((expected) => document.querySelector("textarea")?.value === expected, bio, {
        timeout: timeoutMs,
      })
      .catch(() => {});
    const keptBio = await bioBox.inputValue();
    const accountCrash = /Something went wrong/.test(
      (await page.locator("body").innerText()) || "",
    );
    record("account-save-details", photoSignIn === 0 && !accountCrash && keptBio.includes(bio), {
      note: `photoSignIn=${photoSignIn} bio=${keptBio.slice(0, 80)}`,
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await setFixture(context, base, { role: "parent", plan: "paid" });
    await page.goto(new URL("/parent", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const paidPlaces = await upgradePlaces(page);
    const paidCheckout = await page.locator('[data-ke="plan-checkout"]').count();
    let managed = (await page.locator('[data-ke="manage-or-cancel"]').count()) > 0;
    if (!subscriptionsOff) {
      await openWebsiteMenu(page);
      await clickDrawerUpgrade(page);
      await page
        .locator('[data-ke="manage-or-cancel"]')
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
      managed = (await page.locator('[data-ke="manage-or-cancel"]').count()) > 0;
    }
    record(
      "upgrade-my-plan-parent",
      subscriptionsOff
        ? paidPlaces.header === "" &&
            paidPlaces.panel === "" &&
            paidPlaces.drawer === "" &&
            !managed &&
            paidCheckout === 0
        : paidPlaces.drawer === "My plan" && managed,
      {
        note: `${subscriptionsOff ? "subscriptions-off" : "subscriptions-on"} ${JSON.stringify(paidPlaces)} checkout=${paidCheckout}`,
      },
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    await setFixture(context, base, { role: "provider" });
    const daycareParent = await gotoSettled(page, new URL("/parent", base).href);
    // One account per role: a daycare account has no Parent desk (Admin-only switching).
    await page.waitForURL(/\/provider/i, { timeout: timeoutMs }).catch(() => {});
    record("redirect-daycare-from-parent", new URL(page.url()).pathname === "/provider", {
      note: page.url(),
      status: daycareParent?.status() ?? 0,
    });
    const daycareDesk = await gotoSettled(page, new URL("/provider", base).href);
    await page.waitForURL(/\/provider/i, { timeout: timeoutMs }).catch(() => {});
    const daycareHome = /\/provider/i.test(page.url());
    record("daycare-own-desk", daycareHome, {
      note: page.url(),
      status: daycareDesk?.status() ?? 0,
    });
    await page
      .locator('[data-ke="daycare-desk"][data-settled="1"]:visible')
      .first()
      .waitFor({ timeout: timeoutMs });
    const operatorLeaks = await page
      .locator(
        '[data-ke="guest-view"], [data-ke="view-as-picker"], [data-ke="test-listing-toggle"], [data-ke="site-health"], [data-ke="location-checker"], [data-ke="people-search"]',
      )
      .count();
    record("operator-tools-hidden-provider", operatorLeaks === 0, {
      note: `widgets ${operatorLeaks}`,
    });
    const daycareCardNew = await page.locator('[data-ke="upgrade-card"]').count();
    record("daycare-card-new", daycareCardNew === 0, { note: `cards ${daycareCardNew}` });
    await shot(page, "daycare-390", 390, '[data-ke="daycare-desk"]');
    await shot(page, "daycare-desktop", 1280, '[data-ke="daycare-desk"]');
    await openAppMenu(page);
    const daycareMenu = await page.locator('main[data-ke="app-menu"]').innerText();
    const daycareBarNow = await page.locator('[data-ke="app-tab-bar"]').innerText();
    const daycareNav = `${daycareBarNow}\n${daycareMenu}`;
    await page.goto(new URL("/provider", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const daycareCross = mentions(daycareNav, [
      "Saved",
      "Requests & tours",
      "I'm a parent",
      "Try Parent Plus",
    ]);
    const daycarePlaces = await upgradePlaces(page);
    const daycareChrome = await page.locator("body").innerText();
    const daycareSignIn = /parent sign in|daycare sign in/i.test(daycareChrome);
    record(
      "menu-daycare",
      daycareHome &&
        daycareCross.length === 0 &&
        /today/i.test(daycareNav) &&
        !daycareSignIn &&
        daycarePlaces.header === "" &&
        daycarePlaces.panel === "" &&
        daycarePlaces.drawer === "",
      {
        note: daycareSignIn
          ? "sign-in leak"
          : daycareCross.join(",") || JSON.stringify(daycarePlaces),
      },
    );
    // Pure daycare fixture (role=provider), not an admin who also owns centres.
    const daycareBar = await appBarText(page, new URL("/provider", base).href);
    record(
      "bottom-bar-daycare",
      daycareBar.indexOf("Today") >= 0 &&
        daycareBar.indexOf("Calendar") > daycareBar.indexOf("Today") &&
        daycareBar.indexOf("Listings") > daycareBar.indexOf("Calendar") &&
        daycareBar.indexOf("Messages") > daycareBar.indexOf("Listings") &&
        daycareBar.indexOf("Menu") > daycareBar.indexOf("Messages") &&
        !daycareBar.includes("Desk") &&
        !daycareBar.includes("Enquiries") &&
        !daycareBar.includes("Upgrade") &&
        !daycareBar.includes("My plan") &&
        !daycareBar.includes("Subscription") &&
        !daycareBar.includes("Earnings") &&
        !/\bSaved\b/.test(daycareBar) &&
        !/\bEnrolled\b/.test(daycareBar),
      { note: `role=provider ${daycareBar}` },
    );
    await page.setViewportSize({ width: 1512, height: 900 });
    await setFixture(context, base, { role: "provider", engagement: true });
    await page.goto(new URL("/provider", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page.locator('[data-ke="app-tab-bar"]').waitFor({ timeout: timeoutMs });
    const daycareSide = (
      (await page
        .locator('[data-ke="app-tab-bar"]')
        .innerText()
        .catch(() => "")) || ""
    ).replace(/\s+/g, " ");
    // One header (4 Dec 2026): on the website the daycare's Menu tab is the menu pill, so the
    // header shows exactly Today, Calendar, Listings, Messages and the pill's list must open.
    let daycareMenuOk = /\bMenu\b/.test(daycareSide);
    let daycareMenuNote = "menu tab";
    if (await websitePill(page)) {
      const root = await openHeaderMenu(page);
      await checkWebsiteHeader(page, "daycare");
      const pillRows = await page
        .locator(`${root} [data-nav="account"]:visible, ${root} [data-nav="sign-out"]:visible`)
        .count();
      const pillText = (
        (await page
          .locator(root)
          .innerText()
          .catch(() => "")) || ""
      ).replace(/\s+/g, " ");
      await page.keyboard.press("Escape");
      daycareMenuOk =
        !/\bMenu\b/.test(daycareSide) && pillRows === 2 && !/\bUpgrade\b/.test(pillText);
      daycareMenuNote = `pill rows=${pillRows} list=${pillText.slice(0, 160)}`;
    }
    await page
      .locator('[data-ke="tab-web-badge"]')
      .waitFor({ state: "visible", timeout: timeoutMs });
    await page.evaluate(() => document.fonts.ready);
    for (const width of daycareHeaderWidths) {
      await page.setViewportSize({ width, height: 900 });
      const geometry = await page.evaluate(daycareHeaderGeometry);
      record(
        `daycare-header-geometry-${width}`,
        Boolean(
          geometry &&
          geometry.offset <= 4 &&
          geometry.clearsSides &&
          /^(?:[1-9]\d*|99\+)$/.test(geometry.count) &&
          !geometry.overlapsIcon &&
          !geometry.overlapsLabel,
        ),
        { note: JSON.stringify(geometry) },
      );
    }
    record(
      "sidebar-daycare",
      (await page.locator('[data-ke="desk-desktop-nav"]').count()) === 0 &&
        /\bToday\b/.test(daycareSide) &&
        /\bCalendar\b/.test(daycareSide) &&
        /\bListings\b/.test(daycareSide) &&
        /\bMessages\b/.test(daycareSide) &&
        daycareMenuOk &&
        !/\bPromote\b/.test(daycareSide) &&
        !/\bUpgrade\b/.test(daycareSide),
      { note: `${daycareSide.slice(0, 200)} | ${daycareMenuNote}` },
    );
    record("signed-in-desks-no-error", parentDeskQuiet && (await pageIsQuiet(page)), {
      note: "parent and provider rendered",
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await setFixture(context, base, { role: "provider", plan: "paid" });
    await page.goto(new URL("/provider", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const daycarePaidPlaces = await upgradePlaces(page);
    record(
      "upgrade-my-plan-daycare",
      daycarePaidPlaces.header === "" &&
        daycarePaidPlaces.panel === "" &&
        daycarePaidPlaces.drawer === "",
      { note: JSON.stringify(daycarePaidPlaces) },
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    await setFixture(context, base, { role: "provider" });
    await page.goto(new URL("/provider", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page.locator('[data-ke="daycare-desk"]:visible').first().waitFor({ timeout: timeoutMs });
    const daycareUpgrade = await page.locator('[data-nav="upgrade"]').count();
    await page.goto(new URL("/provider/subscription", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page.waitForURL(/\/provider/i, { timeout: timeoutMs }).catch(() => {});
    const daycareCheckout = await page.locator('[data-ke="plan-checkout"]').count();
    const leftSubscription = !/\/provider\/subscription/i.test(page.url());
    record(
      "daycare-checkout-two-clicks",
      daycareUpgrade === 0 && daycareCheckout === 0 && leftSubscription,
      {
        note: `upgrade=${daycareUpgrade} checkout=${daycareCheckout} url=${page.url()}`,
      },
    );

    await page.setViewportSize({ width: 1280, height: 900 });
    await setFixture(context, base, { role: "parent" });
    await gotoSettled(page, new URL("/parent", base).href);
    await page.locator('[data-ke="parent-home"]').waitFor({ timeout: timeoutMs });
    let parentPlusOk = false;
    let parentPlusNote = "";
    if (subscriptionsOff) {
      const parentHeaderUpgrade = (
        (await page
          .locator('[data-ke="desk-desktop-nav"] [data-nav="upgrade"]')
          .innerText()
          .catch(() => "")) || ""
      ).trim();
      const parentUpgradeCount = await page.locator('[data-nav="upgrade"]').count();
      await page.goto(new URL("/parent?tab=subscription", base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      await page
        .waitForFunction(() => new URL(location.href).searchParams.get("tab") !== "subscription", {
          timeout: timeoutMs,
        })
        .catch(() => {});
      const stayedOffSubscription = !/tab=subscription/i.test(page.url());
      const parentCheckout = await page.locator('[data-ke="plan-checkout"]').count();
      const parentSubscription = await page.locator('[data-ke="parent-subscription"]').count();
      parentPlusOk =
        parentHeaderUpgrade === "" &&
        parentUpgradeCount === 0 &&
        stayedOffSubscription &&
        parentCheckout === 0 &&
        parentSubscription === 0;
      parentPlusNote = `subscriptions-off label=${parentHeaderUpgrade || "none"} links=${parentUpgradeCount} left=${page.url()} checkout=${parentCheckout} panel=${parentSubscription}`;
    } else {
      await openAppMenu(page);
      const parentHeaderUpgrade = (
        (await page
          .locator('[data-ke="app-menu"] [data-nav="upgrade"]:visible')
          .first()
          .innerText()
          .catch(() => "")) || ""
      ).trim();
      await page.locator('[data-ke="app-menu"] [data-nav="upgrade"]').click();
      await page.waitForURL(/tab=subscription/i, { timeout: timeoutMs }).catch(() => {});
      const deskPlus = page.locator('[data-ke="plan-checkout"]:visible').first();
      await deskPlus.waitFor({ timeout: timeoutMs }).catch(() => {});
      const parentDeskHit = page
        .waitForRequest((req) => req.url().includes("cs_test_e2e_mock"), { timeout: timeoutMs })
        .catch(() => null);
      if ((await deskPlus.count()) > 0) await deskPlus.click();
      const parentDeskReached = Boolean(await parentDeskHit);
      await settleMockCheckout(page);
      await gotoSettled(page, new URL("/parent", base).href);
      await openWebsiteMenu(page);
      await clickDrawerUpgrade(page);
      await page.waitForURL(/tab=subscription/i, { timeout: timeoutMs }).catch(() => {});
      const homePlus = page.locator('[data-ke="plan-checkout"]:visible').first();
      await homePlus.waitFor({ timeout: timeoutMs }).catch(() => {});
      const parentHomeHit = page
        .waitForRequest((req) => req.url().includes("cs_test_e2e_mock"), { timeout: timeoutMs })
        .catch(() => null);
      if ((await homePlus.count()) > 0) await homePlus.click();
      const parentHomeReached = Boolean(await parentHomeHit);
      await settleMockCheckout(page);
      parentPlusOk = parentHeaderUpgrade === "Upgrade" && parentDeskReached && parentHomeReached;
      parentPlusNote = `subscriptions-on ${parentHeaderUpgrade} desk=${parentDeskReached} home=${parentHomeReached}`;
    }
    record("parent-plus-two-clicks", parentPlusOk, { note: parentPlusNote });

    await page.setViewportSize({ width: 1280, height: 900 });
    await setFixture(context, base, { role: "parent", activity: true });
    await page.goto(new URL("/parent", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page.locator('[data-ke="parent-home"]').waitFor({ timeout: timeoutMs });
    await shot(page, "parent-active", 1280, '[data-ke="parent-home"]');
    if (!subscriptionsOff) {
      await page.locator('[data-ke="upgrade-card"]').waitFor({ timeout: timeoutMs });
    }
    const parentCardNow = await page.locator('[data-ke="upgrade-card"]').count();
    if (parentCardNow > 0 || !subscriptionsOff) {
      await page.locator('[data-ke="upgrade-card-dismiss"]').click();
      await page
        .locator('[data-ke="upgrade-card"]')
        .waitFor({ state: "hidden", timeout: timeoutMs });
    }
    await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs });
    await page.locator('[data-ke="parent-home"]').waitFor({ timeout: timeoutMs });
    const parentCardAfter = await page.locator('[data-ke="upgrade-card"]').count();
    record(
      "parent-card-dismissed",
      (subscriptionsOff ? parentCardNow === 0 : parentCardNow > 0) && parentCardAfter === 0,
      {
        note: `${subscriptionsOff ? "subscriptions-off" : "subscriptions-on"} before=${parentCardNow} after=${parentCardAfter}`,
      },
    );

    await setFixture(context, base, { role: "provider", activity: true });
    await page.goto(new URL("/provider", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page.locator('[data-ke="daycare-desk"]:visible').first().waitFor({ timeout: timeoutMs });
    const daycareCardAfter = await page.locator('[data-ke="upgrade-card"]').count();
    record("daycare-card-dismissed", daycareCardAfter === 0, { note: `cards ${daycareCardAfter}` });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.context().clearCookies();
    await page.goto(new URL("/search?q=Winnipeg%2C+MB", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const listingSearch = await roleListingFromSearch(page);
    const listingHref = listingSearch.href;
    if (!listingHref) {
      record("listing-role-actions", false, {
        note: "no public listing link on /search",
        search: listingSearch.diagnostics,
      });
    } else {
      if (listingSearch.diagnostics.retried)
        record("listing-search-retry", true, { search: listingSearch.diagnostics });
      const listingUrl = new URL(listingHref, base).href;
      const slug = listingHref.split("/daycare/")[1]?.split(/[?#]/)[0] || "";
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(listingUrl, { waitUntil: "domcontentloaded", timeout: timeoutMs });
      await dismissCookieBar(page);
      await page
        .locator('[data-ke="listing-parent-actions"]:visible')
        .first()
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
      const guestActions = await page.locator('[data-ke="listing-parent-actions"]:visible').count();
      const save = page
        .getByRole("link", { name: /^save$/i })
        .or(page.getByRole("button", { name: /^save$/i }));
      const tour = page.getByRole("button", { name: /book a tour/i });
      if (await save.count()) await save.first().click();
      else if (await tour.count()) await tour.first().click();
      const guestSheet = page.locator('[data-ke="save-signin-sheet"]');
      if (await guestSheet.count())
        await guestSheet.getByRole("button", { name: /^sign in$/i }).click();
      await page.waitForURL(/\/login/i, { timeout: timeoutMs }).catch(() => {});
      record("listing-guest-signin", guestActions > 0 && /\/login/i.test(page.url()), {
        note: `actions=${guestActions} save=${await save.count()} tour=${await tour.count()} url=${page.url()}`,
      });

      await setFixture(context, base, { role: "provider" });
      await page.goto(listingUrl, { waitUntil: "domcontentloaded", timeout: timeoutMs });
      await page
        .locator("h1")
        .first()
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
      const otherParent = await page.locator('[data-ke="listing-parent-actions"]').count();
      const otherEdit = await page.locator('[data-ke="listing-edit"]').count();
      record("listing-daycare-other", otherParent === 0 && otherEdit === 0, {
        note: `parent=${otherParent} edit=${otherEdit}`,
      });

      await setFixture(context, base, { role: "provider", own: slug });
      await page.goto(listingUrl, { waitUntil: "domcontentloaded", timeout: timeoutMs });
      await page
        .locator('[data-ke="listing-edit"]')
        .first()
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
      const ownParent = await page.locator('[data-ke="listing-parent-actions"]').count();
      const ownEdit = await page.locator('[data-ke="listing-edit"]').count();
      record("listing-daycare-own", ownParent === 0 && ownEdit > 0, {
        note: `parent=${ownParent} edit=${ownEdit} slug=${slug}`,
      });

      // Dec 5 E2E: the short /c/ centre page showed "Request a tour" and
      // "Join the waitlist" to the daycare that owns it. No claim-review
      // status ("WAITING") may show to anyone but the owner or admin either.
      await page.goto(new URL(`/c/${slug}`, base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      await page
        .locator('[data-ke="centre-mini-site"]')
        .first()
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
      await page
        .locator('[data-ke="centre-mini-site-actions"], [data-ke="centre-mini-site"] .ke-skel')
        .first()
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
      await page.waitForTimeout(800);
      const miniAsks = await page
        .locator(
          '[data-ke="centre-mini-site"] a[href*="ask=tour"], [data-ke="centre-mini-site"] a[href*="ask=waitlist"]',
        )
        .count();
      record("centre-page-daycare-own", miniAsks === 0, { note: `asks=${miniAsks} slug=${slug}` });

      // A daycare browsing search must not be told its map shows "Saved centres only".
      await page.setViewportSize({ width: 1280, height: 900 });
      await page.goto(new URL("/search?q=Winnipeg%2C+MB", base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      await page.waitForTimeout(1500);
      const savedOnly = await page.getByText(/^Saved centres only$/).count();
      record("search-map-daycare-no-saved-only", savedOnly === 0, {
        note: `savedOnly=${savedOnly}`,
      });

      // Phone daycare menu: Badges once (it was listed under Business and again under Your centre).
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(new URL("/menu", base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      await page
        .locator('[data-ke="phone-menu-groups"]:visible')
        .first()
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
      await page.waitForTimeout(800);
      const badgeRows = await page
        .locator('[data-ke="phone-menu-groups"]:visible a[href*="desk=top-rated"]')
        .count();
      record("menu-daycare-phone-badges-once", badgeRows <= 1, { note: `badges=${badgeRows}` });
      await page.setViewportSize({ width: 1280, height: 900 });
    }

    await page.setViewportSize({ width: 1280, height: 900 });
    await setFixture(context, base, { role: "provider", activity: true });
    await context.clearCookies();
    await page.goto(new URL("/search?q=Winnipeg%2C+MB", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    // Explore look (3 Dec 2026): the quick filters live inside the Filters sheet.
    // The button works once the page has hydrated: tap again until the sheet opens.
    for (let attempt = 0; attempt < 8; attempt += 1) {
      await page
        .locator('[data-ke="explore-filters-toggle"]:visible, [data-ke="msv2-filters"]:visible')
        .first()
        .click({ timeout: timeoutMs });
      if (
        await page
          .locator("#search-filters")
          .waitFor({ state: "visible", timeout: 4000 })
          .then(
            () => true,
            () => false,
          )
      )
        break;
    }
    const liveChip = page.locator('[data-ke="live-on-kidease"]').first();
    await liveChip.waitFor({ state: "visible", timeout: timeoutMs });
    await liveChip.click();
    await page.waitForURL(/[?&]live=1(?:&|$)/, { timeout: timeoutMs }).catch(() => {});
    const liveUrl = page.url();
    const liveQuoted = /live=%22|live=%221%22|live="1"/.test(liveUrl);
    const liveParam = /[?&]live=1(?:&|$)/.test(liveUrl);
    const countLine = page.locator('[data-ke="search-count"]');
    await countLine.waitFor({ state: "visible", timeout: timeoutMs }).catch(() => {});
    const countDeadline = Date.now() + timeoutMs;
    let liveSnapshot = await searchSmokeSnapshot(page);
    while (!positiveLiveSearchCount(liveSnapshot) && Date.now() < countDeadline) {
      await page.waitForTimeout(200);
      liveSnapshot = await searchSmokeSnapshot(page);
    }
    const countText = liveSnapshot.count;
    const liveCountOk = positiveLiveSearchCount(liveSnapshot);
    const browse = page.locator('[data-ke="browse-directory"]');
    const browseHref =
      (await browse
        .first()
        .getAttribute("href")
        .catch(() => "")) || "";
    const browseOk = /\/daycare\/city\/winnipeg(?:[/?#]|$)/.test(browseHref);
    record("live-chip-url", liveParam && !liveQuoted && liveCountOk && browseOk, {
      note: `${liveUrl} count=${countText} browse=${browseHref}`,
      search: liveSnapshot,
    });
    const shots = join(dirname(outDir), "shots");
    await page.screenshot({ path: join(shots, "live-chip.png"), fullPage: false });
    // Release the desktop map before opening the phone version.
    await page.goto("about:blank");
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(liveUrl, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await page
      .locator('[data-ke="msv2-list"]:visible, [data-ke="search-count"]:visible')
      .first()
      .waitFor({ timeout: timeoutMs });
    await page.screenshot({ path: join(shots, "live-chip-390.png"), fullPage: false });

    await page.goto("about:blank");
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(new URL("/search?q=Edmonton%2C+AB&live=1", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page.waitForURL(/[?&]live=1(?:&|$)/, { timeout: timeoutMs }).catch(() => {});
    const edmontonUrl = page.url();
    const edmontonQuoted = /live=%22|live=%221%22|live="1"/.test(edmontonUrl);
    const edmontonParam = /[?&]live=1(?:&|$)/.test(edmontonUrl);
    const kidsWorld = page.locator('[data-slug="kids-world-daycare-kh2t"]');
    const kidsWorldVisible = await kidsWorld
      .first()
      .waitFor({ state: "visible", timeout: timeoutMs })
      .then(() => true)
      .catch(() => false);
    const edmontonBrowse =
      (await page
        .locator('[data-ke="browse-directory"]')
        .first()
        .getAttribute("href")
        .catch(() => "")) || "";
    record(
      "live-edmonton-kids-world",
      edmontonParam &&
        !edmontonQuoted &&
        kidsWorldVisible &&
        /\/daycare\/city\/edmonton(?:[/?#]|$)/.test(edmontonBrowse),
      {
        note: `${edmontonUrl} card=${kidsWorldVisible} browse=${edmontonBrowse}`,
      },
    );

    await setFixture(context, base, { role: "parent" });
    const parentAdmin = await page.goto(new URL("/admin", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const parentAdminBody = await page
      .locator("body")
      .innerText()
      .catch(() => "");
    const parentAdminGate = classifyAdminGate({
      finalUrl: page.url(),
      status: parentAdmin?.status() ?? 0,
      bodyText: parentAdminBody,
    });
    record("admin-parent-404", parentAdminGate.ok && parentAdminGate.kind === "not-found", {
      note: parentAdminGate.kind,
      status: parentAdmin?.status() ?? 0,
    });

    const parentFeatures = await page.goto(new URL("/admin/features", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const parentFeaturesBody = await page
      .locator("body")
      .innerText()
      .catch(() => "");
    const parentFeaturesGate = classifyAdminGate({
      finalUrl: page.url(),
      status: parentFeatures?.status() ?? 0,
      bodyText: parentFeaturesBody,
    });
    record(
      "admin-features-parent-404",
      parentFeaturesGate.ok && parentFeaturesGate.kind === "not-found",
      {
        note: parentFeaturesGate.kind,
        status: parentFeatures?.status() ?? 0,
      },
    );

    await context.clearCookies();
    const signedOutAdmin = await page.goto(new URL("/admin", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const signedOutBody = await page
      .locator("body")
      .innerText()
      .catch(() => "");
    const signedOutGate = classifyAdminGate({
      finalUrl: page.url(),
      status: signedOutAdmin?.status() ?? 0,
      bodyText: signedOutBody,
    });
    record("admin-signed-out-404", signedOutGate.ok && signedOutGate.kind === "not-found", {
      note: signedOutGate.kind,
      status: signedOutAdmin?.status() ?? 0,
    });

    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(new URL("/login?role=admin", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const adminLoginTitle = (
      (await page
        .locator("h1")
        .first()
        .innerText()
        .catch(() => "")) || ""
    ).trim();
    record("login-role-admin-plain", !/operator|admin/i.test(adminLoginTitle), {
      note: adminLoginTitle,
    });
    const emailInput = page.locator('input[type="email"]');
    await emailInput.waitFor({ state: "visible", timeout: timeoutMs });
    const ownerEmail = "kyle@kidease.ca";
    let ownerForm = false;
    for (let attempt = 0; attempt < 4 && !ownerForm; attempt += 1) {
      await emailInput.fill(ownerEmail);
      ownerForm = await page
        .locator('[data-ke="admin-email-first"]')
        .waitFor({ state: "visible", timeout: 4000 })
        .then(() => true)
        .catch(() => false);
    }
    const ownerTitle = (
      (await page
        .locator("h1")
        .first()
        .innerText()
        .catch(() => "")) || ""
    ).trim();
    const ownerValue = await emailInput.inputValue().catch(() => "");
    const ownerSocial = await page.locator('[data-ke="social-sign-in"]').count();
    record(
      "owner-email-password",
      ownerForm && ownerSocial === 0 && !/operator|admin/i.test(ownerTitle),
      {
        note: `${ownerTitle} value=${ownerValue} social=${ownerSocial}`,
      },
    );
    const twoFactorPath = `/${"verify"}-${"2fa"}`;
    await page.goto(`${new URL(twoFactorPath, base).href}?next=/admin`, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page.waitForURL(/\/login/i, { timeout: timeoutMs }).catch(() => {});
    const verifyTitle = (
      (await page
        .locator("h1")
        .first()
        .innerText()
        .catch(() => "")) || ""
    ).trim();
    record(
      "verify-2fa-admin-next-plain",
      /\/login/i.test(page.url()) && !/operator|admin/i.test(verifyTitle),
      {
        note: `${page.url()} ${verifyTitle}`,
      },
    );
  } catch (err) {
    record("role-fixture", false, { note: err instanceof Error ? err.message : String(err) });
  } finally {
    await page
      .context()
      .clearCookies()
      .catch(() => {});
    await page.setViewportSize({ width: 1280, height: 800 }).catch(() => {});
  }
}

function record(name, pass, detail = {}) {
  results.push({ name, ok: pass, ...detail });
  const mark = pass ? "ok" : "FAIL";
  console.log(`[e2e] ${mark}  ${name}${detail.note ? ` — ${detail.note}` : ""}`);
}

async function openSearchPanel(page) {
  // The website home shows Where / Child's age / Start date; its Where field is the entry
  // there, and the one pill is the entry everywhere else. Exactly one is visible.
  const entry = page.locator("[data-search-entry]:visible");
  const panel = page.locator('[data-ke="msv2-sheet"][open]');
  await page.waitForFunction(
    () => {
      const pill = [...document.querySelectorAll("[data-search-entry]")].find(
        (el) => el.offsetParent !== null,
      );
      return (
        pill &&
        Object.keys(pill).some(
          (key) => key.startsWith("__reactProps$") && typeof pill[key]?.onClick === "function",
        )
      );
    },
    undefined,
    { timeout: timeoutMs },
  );
  await entry.click();
  await panel.waitFor({ timeout: timeoutMs });
  return panel;
}

async function singleSearchSmoke(page, base) {
  const misses = [];
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 800 });
    for (const path of ["/", "/search", "/fr"]) {
      await page.goto(new URL(path, base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      const result = await page.evaluate(() => ({
        pills: [...document.querySelectorAll("[data-search-entry]")].filter(
          (el) => el.offsetParent !== null,
        ).length,
        oldHooks: document.querySelectorAll(
          '[data-search-row="where-when-name"],[data-ke="where-field"],[data-ke="where-controls"],[data-ke="when-calendar"],[data-ke="search-pill"],[data-ke="search-radius"],[data-ke="search-submit"]',
        ).length,
        segmentedForm: [...document.querySelectorAll('form,[role="search"]')].some(
          (form) =>
            [...form.querySelectorAll('button,[role="button"]')].filter((button) =>
              /^(where|when|who|où|quand|qui)\s*\??$/i.test(
                (button.getAttribute("aria-label") || button.innerText || "").trim(),
              ),
            ).length >= 2,
        ),
      }));
      if (
        result.pills !== 1 ||
        result.oldHooks ||
        result.segmentedForm ||
        !(await page.locator("[data-search-entry]:visible").first().isVisible())
      ) {
        misses.push(`${path}@${width}: ${JSON.stringify(result)}`);
      }
    }
  }
  record("single-search-entry", misses.length === 0, {
    note: misses.join(" | ") || "Home, results and French home at 390 and 1280",
  });
}

async function responsiveSearchTopSmoke(browser, base) {
  const page = await browser.newPage({ locale: "en-CA", reducedMotion: "reduce" });
  const misses = [];
  try {
    await page.route(/^https:\/\/(?:maps\.googleapis\.com|maps\.gstatic\.com)\//, (route) =>
      route.abort(),
    );
    for (const [width, height] of [
      [390, 844],
      [768, 1024],
      [1024, 768],
      [1280, 800],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      const response = await page.goto(new URL("/search?q=Winnipeg%2C+MB&look=clean", base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      const laptop = width >= 1024;
      const hero = page.locator('[data-ke="home-search-hero"]');
      const categories = page.locator('[data-ke="home-laptop-categories"]');
      const searchEntry = page.locator("[data-search-entry]:visible");
      await searchEntry.first().waitFor({ timeout: timeoutMs });
      await page.evaluate(() => document.fonts.ready);
      const fits = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth);
      if (
        !response?.ok() ||
        !fits ||
        (await hero.isVisible()) !== laptop ||
        (await categories.isVisible()) !== laptop ||
        (await searchEntry.count()) !== 1
      ) {
        misses.push(`${width}×${height}: unexpected search layout or document width`);
      }
    }
  } catch (error) {
    misses.push(error instanceof Error ? error.message : String(error));
  } finally {
    await page.close();
  }
  record("responsive-search-top", misses.length === 0, {
    note: misses.join(" | ") || "390, 768, 1024, 1280 and 1440 wide",
  });
}

/** Search, Save, language, and login must work with JavaScript, and a missed handler must not put a password in the URL. */
async function clientHandlerSmoke(page, base) {
  try {
    await page.goto(new URL("/", base).href, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    const panel = await openSearchPanel(page);
    const where = panel.locator('[data-ke="msv2-where-input"] input');
    await where.fill("Winnipeg");
    await panel.locator('[data-ke="msv2-next"]').click();
    await panel.locator('[data-ke="msv2-next"]').click();
    await panel.locator('[data-ke="msv2-search"]').click();
    await page.waitForURL(/\/search/i, { timeout: timeoutMs }).catch(() => {});
    const landed = page.url();
    record(
      "home-search-submit",
      /\/search/i.test(landed) && /Winnipeg/i.test(decodeURIComponent(landed)),
      { note: landed.split("?")[0] },
    );

    const save = page.locator("[data-ke=save-listing]").first();
    await save.waitFor({ timeout: timeoutMs });
    const saveHref = (await save.getAttribute("href")) || "";
    record("save-opens-login", /\/login/.test(saveHref) && /why=save/.test(saveHref), {
      note: "href",
    });
    await dismissCookieBar(page);
    await save.click();
    const saveSheet = page.locator('[data-ke="save-signin-sheet"]');
    if (await saveSheet.count())
      await saveSheet.getByRole("button", { name: /^sign in$/i }).click();
    await page.waitForURL(/\/login/i, { timeout: timeoutMs }).catch(() => {});
    record("save-click-login", /\/login/i.test(page.url()) && /why=save/.test(page.url()), {
      note: "login",
    });

    await page.goto(new URL("/menu", base).href, { waitUntil: "networkidle", timeout: timeoutMs });
    const lang = page
      .locator("main[data-ke='app-menu'] select")
      .filter({ has: page.locator("option[value=fr]") })
      .first();
    await lang.waitFor({ timeout: timeoutMs });
    await page.waitForFunction(
      () => {
        const sel = [...document.querySelectorAll("select")].find((node) =>
          [...node.options].some((option) => option.value === "fr"),
        );
        return Boolean(sel && Object.keys(sel).some((key) => key.startsWith("__reactProps")));
      },
      { timeout: timeoutMs },
    );
    await lang.selectOption("fr");
    await page.waitForURL(/\/fr(\/|$)/i, { timeout: timeoutMs }).catch(() => {});
    record("locale-switch", /\/fr(\/|$)/i.test(new URL(page.url()).pathname), {
      note: new URL(page.url()).pathname,
    });

    await page.goto(new URL("/login", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const form = page.locator("[data-ke=email-sign-in]");
    await form.waitFor({ timeout: timeoutMs });
    const method = await form.getAttribute("method");
    await page.locator('input[name="password"]').fill("not-a-real-secret");
    await page
      .locator("[data-ke=email-primary]")
      .click({ timeout: 8000 })
      .catch(() => {});
    await page.waitForTimeout(600);
    record("login-no-password-query", method === "post" && !page.url().includes("password="), {
      note: `method=${method || "missing"}`,
    });
    await page
      .context()
      .clearCookies()
      .catch(() => {});
    await page
      .evaluate(() => {
        sessionStorage.clear();
        localStorage.clear();
      })
      .catch(() => {});
  } catch (err) {
    record("client-handlers", false, { note: err instanceof Error ? err.message : String(err) });
  }
}

async function waitForOrigin(url, ms) {
  const deadline = Date.now() + ms;
  let last = "not tried";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(url, { redirect: "manual" });
      if (res.status > 0) return;
      last = `HTTP ${res.status}`;
    } catch (err) {
      last = String(err?.message || err);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`preview not ready at ${url}: ${last}`);
}

function stagePgliteArtifacts() {
  // Nitro inlines PGLite into the server function, so the relative
  // pglite.data / wasm URLs point at that directory. Copy the package files
  // there or the preview process exits before the first request.
  const dest = join(root, ".vercel/output/functions/__server.func");
  const srcDir = join(root, "node_modules/@electric-sql/pglite/dist");
  for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
    copyFileSync(join(srcDir, name), join(dest, name));
  }
}

function startPreview() {
  // Role smoke signs in real accounts and opens the real plan panels, so the
  // preview needs PGLite when DATABASE_URL is unset. Do not set VERCEL here:
  // that selects the empty SQL backend. Catalogue pages still fall back to
  // the bundled JSON when the database is not Neon.
  const env = { ...process.env };
  if (!String(env.DATABASE_URL || "").trim()) {
    delete env.VERCEL;
    stagePgliteArtifacts();
  }
  // Loopback seed + mocked checkout only. Production builds ignore the role cookie.
  env.E2E_ROLE_FIXTURE = "1";
  env.SHOW_PAY_CTAS = "1";
  env.SUBSCRIPTIONS_ENABLED = "1";
  previewChild = spawn("npm", ["run", "preview"], {
    cwd: root,
    stdio: ["ignore", "pipe", "pipe"],
    env,
    detached: true,
  });
  previewChild.stdout.on("data", (buf) => process.stdout.write(buf));
  previewChild.stderr.on("data", (buf) => process.stderr.write(buf));
  previewChild.on("exit", (code, signal) => {
    if (code && code !== 0 && process.exitCode == null) {
      console.error(`[e2e] preview exited ${code}${signal ? ` / ${signal}` : ""}`);
    }
  });
}

async function restartPreview() {
  stopPreview();
  const probe = origin.endsWith("/") ? origin : `${origin}/`;
  const deadline = Date.now() + 8000;
  while (Date.now() < deadline) {
    try {
      await fetch(probe, { redirect: "manual" });
    } catch {
      break;
    }
    await new Promise((resolve) => setTimeout(resolve, 200));
  }
  previewChild = null;
  startPreview();
  await waitForOrigin(origin, Number(process.env.E2E_PREVIEW_WAIT_MS || 90000));
}

function stopPreview() {
  if (!previewChild?.pid) return;
  const pid = previewChild.pid;
  previewChild.stdout?.destroy();
  previewChild.stderr?.destroy();
  try {
    process.kill(-pid, "SIGTERM");
  } catch {
    try {
      previewChild.kill("SIGTERM");
    } catch {
      /* already gone */
    }
  }
  setTimeout(() => {
    try {
      process.kill(-pid, "SIGKILL");
    } catch {
      /* already gone */
    }
  }, 2000).unref();
}

async function runBrowserSmoke(url) {
  const shot = join(dirname(outDir), "browser-smoke.png");
  const child = spawn(process.execPath, [join(root, "scripts/browser-smoke.mjs"), url, shot], {
    cwd: root,
    stdio: "inherit",
    env: process.env,
  });
  const code = await new Promise((resolve) => {
    const timer = setTimeout(() => {
      child.kill("SIGKILL");
      resolve(1);
    }, 60_000);
    child.on("close", (status) => {
      clearTimeout(timer);
      resolve(status);
    });
  });
  record("browser-smoke", code === 0 || code === 2, {
    note: code === 2 ? "console noise (exit 2) tolerated" : `exit ${code}`,
    exit: code,
  });
}

function requestWithHost(url, host) {
  const parsed = new URL(url);
  const lib = parsed.protocol === "https:" ? https : http;
  return new Promise((resolve, reject) => {
    const req = lib.request(
      {
        hostname: parsed.hostname,
        port: parsed.port || (parsed.protocol === "https:" ? 443 : 80),
        path: `${parsed.pathname}${parsed.search}`,
        method: "GET",
        headers: { host },
      },
      (res) => {
        resolve({ status: res.statusCode ?? 0, location: res.headers.location || "" });
        res.resume();
      },
    );
    req.on("error", reject);
    req.end();
  });
}

async function adminHttpGate(base) {
  const adminUrl = new URL(SMOKE_PATHS.admin, base).href;
  try {
    const res = await requestWithHost(adminUrl, "kidease-git.vercel.app");
    const gate = classifyAdminGate({
      status: res.status,
      locationHeader: res.location,
    });
    record("admin-access-header", gate.ok, {
      note: gate.ok ? gate.kind : gate.reason,
      status: res.status,
      location: res.location,
    });
    return;
  } catch {
    /* Host override is best-effort; Playwright guest gate is the CI assertion. */
  }
  record("admin-access-header", true, {
    note: "skipped Host override (local guest /login gate still required)",
    skipped: true,
  });
}

async function openExploreFilters(page) {
  const toggle = page
    .locator('[data-ke="explore-filters-toggle"]:visible, [data-ke="msv2-filters"]:visible')
    .first();
  const sheet = page.locator('[data-ke="explore-filters-sheet"]');
  const ready = await toggle
    .waitFor({ state: "visible", timeout: timeoutMs })
    .then(() => true)
    .catch(() => false);
  if (!ready) return false;
  for (let attempt = 0; attempt < 3; attempt += 1) {
    if (await sheet.isVisible().catch(() => false)) return true;
    await toggle.click({ timeout: timeoutMs }).catch(() => {});
    const seen = await sheet
      .waitFor({ state: "visible", timeout: 5000 })
      .then(() => true)
      .catch(() => false);
    if (seen) return true;
  }
  return false;
}

async function rankingSortSmoke(page, base) {
  const shotDir = dirname(outDir);
  await page.setViewportSize({ width: 390, height: 844 });
  const bestResp = await page.goto(new URL("/search?rank=best", base).href, {
    waitUntil: "domcontentloaded",
    timeout: timeoutMs,
  });
  await page
    .getByRole("button", { name: /^Essential$/ })
    .click({ timeout: 4000 })
    .catch(() => {});
  const opened = await openExploreFilters(page);
  const bestOn = await page
    .locator('[data-ke="sort-best"]')
    .first()
    .waitFor({ state: "visible", timeout: timeoutMs })
    .then(() => true)
    .catch(() => false);
  const bestCount = await page.locator('[data-ke="sort-best"]').count();
  const nearestCount = await page.locator('[data-ke="sort-nearest"]').count();
  const whyCount = await page.locator('[data-ke="why-match"]').count();
  await page
    .screenshot({ path: join(shotDir, "ranking-best-390.png"), fullPage: false })
    .catch(() => {});
  await page.setViewportSize({ width: 1280, height: 800 });
  await page
    .screenshot({ path: join(shotDir, "ranking-best-1280.png"), fullPage: false })
    .catch(() => {});
  record(
    "ranking-best-sort",
    (bestResp?.status() ?? 0) < 500 && opened && bestOn && bestCount > 0 && nearestCount > 0,
    {
      note: `status=${bestResp?.status() ?? 0} best=${bestCount} nearest=${nearestCount} why=${whyCount}`,
    },
  );

  await page.goto(new URL("/search?rank=nearest", base).href, {
    waitUntil: "domcontentloaded",
    timeout: timeoutMs,
  });
  await openExploreFilters(page);
  const hidden = await page.locator('[data-ke="sort-best"]').count();
  record("ranking-nearest-fallback", hidden === 0, { note: `sort-best=${hidden}` });
  await page.setViewportSize({ width: 1280, height: 800 });
}

const FR_CHROME_BANNED = [
  /\bSign in\b/,
  /\bSign up\b/,
  /\bFree forever\b/i,
  /gratuit pour toujours/i,
  /\bFor daycares\b/,
  /\bClaim listing\b/,
  /\bList your daycare\b/,
  /\bContact us\b/,
  /\bBrowse by city\b/,
  /\bHow we verify listings\b/,
  /\bDaycare requirements\b/,
  /\bFree founding period\b/,
  /\bPhoto pending\b/i,
];

async function frenchChromeSmoke(page, base) {
  const pages = [
    // Old English-named French addresses 301 to French ones (3 Dec 2026).
    ["/fr/claim", "/fr/revendiquer"],
    // Flag off redirects to the French home. Flag on stays on /fr/plans. Both start with /fr.
    ["/fr/plans", "/fr"],
    ["/fr/compare", "/fr/comparer"],
    ["/fr/cities", "/fr/cities"],
    ["/fr/signup", "/fr/signup"],
    ["/fr/verify", "/fr/verify"],
    ["/fr/report", "/fr/report"],
    ["/fr/daycare-requirements", "/fr/daycare-requirements"],
    ["/fr/search", "/fr/recherche"],
    ["/fr/recherche", "/fr/recherche"],
    ["/fr/daycare/city/winnipeg", "/fr/daycare/city/winnipeg"],
  ];
  const misses = [];
  for (const [path, canonicalIncludes] of pages) {
    const res = await page.goto(new URL(path, base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    const status = res?.status() ?? 0;
    const landed = new URL(page.url()).pathname;
    const canonical = await page
      .locator('link[rel="canonical"]')
      .first()
      .getAttribute("href")
      .catch(() => "");
    const langs = await page
      .locator('link[rel="alternate"]')
      .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("hreflang")).filter(Boolean));
    const text = await page.evaluate(() => {
      const bits = [];
      for (const sel of ["header", "main h1", "footer"]) {
        const el = document.querySelector(sel);
        if (el) bits.push(el.textContent || "");
      }
      if (!location.pathname.includes("/daycare/city/")) {
        const main = document.querySelector("main");
        if (main) bits.push(main.textContent || "");
      }
      return bits.join("\n").replace(/\s+/g, " ");
    });
    const hit = FR_CHROME_BANNED.find((re) => re.test(text));
    const hreflangOk = ["en", "fr", "x-default"].every((lang) => langs.includes(lang));
    if (
      status >= 400 ||
      !landed.startsWith(canonicalIncludes) ||
      !String(canonical).includes(canonicalIncludes) ||
      !hreflangOk ||
      hit
    ) {
      misses.push(`${path}:${status}:${landed}:${hit ? hit.source : canonicalIncludes}`);
    }
  }
  record("fr-public-chrome", misses.length === 0, {
    note: misses.length ? misses.join(" ") : `${pages.length} French pages`,
  });
}

const RADIUS_LABEL_WIDTHS = [320, 360, 390, 412, 430, 480, 640, 767, 834, 1023, 1280];
const RADIUS_LABEL_OPTIONS = ["5", "10", "25", "50"];

/** Every home radius option stays fully visible from 320px up. Desktop width stays capped. */
/**
 * Laptop split map (clean look, 1120px+): the Map pill opens the map beside the list while
 * view stays "list". That map must still read the scoped search pins (searchDaycareMap);
 * before this guard it never asked and showed "0 daycares" next to a full list.
 */
async function laptopSplitMapPinsSmoke(browser, base) {
  const page = await browser.newPage({
    viewport: { width: 1280, height: 900 },
    locale: "en-CA",
    reducedMotion: "reduce",
  });
  const origin = new URL(base).origin;
  const mapReads = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (url.origin === origin && isSearchMapServerFnPath(url.pathname))
      mapReads.push(response.status());
  });
  let note = "";
  let ok = false;
  try {
    await page.goto(new URL("/search?q=Winnipeg%2C+MB&look=clean", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await dismissCookieBar(page);
    await page
      .locator('[data-ke="search-count"]:visible')
      .first()
      .waitFor({ timeout: timeoutMs })
      .catch(() => {});
    const pill = page.locator('[data-ke="search-map-visibility"]');
    const split = page.locator('[data-ke="search-split-map"]');
    await split.waitFor({ state: "visible", timeout: timeoutMs });
    await pill.click();
    await split.waitFor({ state: "hidden", timeout: timeoutMs });
    await pill.click();
    await split.waitFor({ state: "visible", timeout: timeoutMs });
    const splitOpen = await split.isVisible();
    const deadline = Date.now() + timeoutMs;
    while (splitOpen && !mapReads.some((status) => status === 200) && Date.now() < deadline)
      await page.waitForTimeout(200);
    const listMode = new URL(page.url()).searchParams.get("view") !== "map";
    ok = splitOpen && listMode && mapReads.some((status) => status === 200);
    note = `split=${splitOpen} listView=${listMode} mapReads=${mapReads.join(",") || "none"}`;
  } catch (error) {
    note = `error: ${error instanceof Error ? error.message : String(error)}`;
  } finally {
    await page.close().catch(() => {});
  }
  record("laptop-split-map-pins", ok, { note });
}

async function radiusLabelSmoke(page, base) {
  const misses = [];
  for (const width of RADIUS_LABEL_WIDTHS) {
    await page.setViewportSize({ width, height: 800 });
    for (const path of ["/", "/fr"]) {
      const res = await page.goto(new URL(path, base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      if ((res?.status() ?? 0) >= 400) {
        misses.push(`${path}@${width}:status`);
        continue;
      }
      await openSearchPanel(page);
      await page.evaluate(() => document.fonts?.ready).catch(() => {});
      const report = await page.evaluate((options) => {
        const select = [...document.querySelectorAll('[data-ke="msv2-radius"]')].find(
          (el) => el.getBoundingClientRect().width > 0,
        );
        if (!select) return { missing: true };
        const bad = [];
        for (const km of options) {
          select.value = km;
          const cs = getComputedStyle(select);
          const canvas = document.createElement("canvas");
          const ctx = canvas.getContext("2d");
          ctx.font = `${cs.fontStyle} ${cs.fontWeight} ${cs.fontSize} ${cs.fontFamily}`;
          const label = (select.selectedOptions[0]?.textContent || "").trim();
          const textW = ctx.measureText(label).width;
          const padL = parseFloat(cs.paddingLeft) || 0;
          const padR = parseFloat(cs.paddingRight) || 0;
          const border =
            (parseFloat(cs.borderLeftWidth) || 0) + (parseFloat(cs.borderRightWidth) || 0);
          const appearance = cs.appearance || cs.webkitAppearance || "";
          const arrow = appearance === "none" ? 0 : 28;
          const available = select.clientWidth - padL - padR - border - arrow;
          const box = select.getBoundingClientRect();
          const pageOverflow = document.documentElement.scrollWidth > window.innerWidth + 1;
          const fits =
            label === `${km} km` &&
            available + 0.5 >= textW &&
            box.left >= -1 &&
            box.right <= window.innerWidth + 1 &&
            !pageOverflow;
          if (!fits) bad.push(`${label}:${Math.round(available)}/${Math.round(textW)}`);
        }
        return { bad };
      }, RADIUS_LABEL_OPTIONS);
      if (report.missing) misses.push(`${path}@${width}:missing`);
      else if (report.bad?.length) misses.push(`${path}@${width}:${report.bad.join(",")}`);
    }
  }
  record("radius-labels", misses.length === 0, {
    note: misses.length ? misses.join(" ") : `${RADIUS_LABEL_WIDTHS.length} widths, EN and FR`,
  });
}

async function frenchCityHubSmoke(page, base) {
  const misses = [];
  for (const slug of FR_CITY_HUB_SLUGS) {
    const url = new URL(`/fr/daycare/city/${slug}`, base).href;
    const res = await page.request.get(url).catch(() => null);
    const status = res?.status() ?? 0;
    const html = (await res?.text().catch(() => "")) || "";
    const check = frenchCityHubSsrOk(html);
    if (status !== 200 || !check.ok) {
      misses.push(`${slug}:${status}:${check.reason ?? "bad"}`);
    }
  }
  record("fr-city-hubs", misses.length === 0, {
    note: misses.length ? misses.join(" ") : `${FR_CITY_HUB_SLUGS.length} hubs with h1`,
  });
}

const FIXTURE_PASSWORD = "E2e-role-fixture-pass-1";

async function pageIsQuiet(page) {
  const body =
    (await page
      .locator("body")
      .innerText()
      .catch(() => "")) || "";
  return !/Something went wrong|Une erreur est survenue/i.test(body);
}

async function passwordLogin(page, base, email, locale) {
  const context = page.context();
  await page
    .evaluate(() => {
      try {
        sessionStorage.clear();
        localStorage.removeItem("kidease-locale");
      } catch {
        /* storage unavailable */
      }
    })
    .catch(() => {});
  await context.clearCookies();
  await context.addCookies([
    {
      name: "kidease-locale",
      value: locale === "fr" ? "fr" : "en",
      url: base.endsWith("/") ? base : `${base}/`,
    },
  ]);
  const path = locale === "fr" ? "/fr/login" : "/login";
  await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  const emailBox = page.locator('input[type="email"]');
  await emailBox.waitFor({ state: "visible", timeout: timeoutMs });
  await page.waitForFunction(
    () => {
      const form = document.querySelector('[data-ke="email-sign-in"]');
      return Boolean(form && Object.keys(form).some((key) => key.startsWith("__react")));
    },
    { timeout: timeoutMs },
  );
  await emailBox.fill(email);
  await page.locator('input[type="password"]').fill(FIXTURE_PASSWORD);
  const posted = page.waitForResponse(
    (res) => res.url().includes("/api/auth/sign-in/email") && res.request().method() === "POST",
    { timeout: timeoutMs },
  );
  await page.locator('[data-ke="email-primary"]').click();
  const signIn = await posted;
  if (!signIn.ok()) {
    const body = await signIn.text().catch(() => "");
    throw new Error(`sign-in HTTP ${signIn.status()} ${body.slice(0, 180)}`);
  }
  const offer = page.locator('[data-ke="passkey-offer"]');
  const deadline = Date.now() + timeoutMs;
  let dismissedOffer = false;
  while (Date.now() < deadline) {
    const path = new URL(page.url()).pathname;
    if (!/\/login\/?$/i.test(path)) return;
    if (!dismissedOffer && (await offer.isVisible().catch(() => false))) {
      dismissedOffer = true;
      await offer.getByRole("button", { name: /not now|pas maintenant/i }).click();
    }
    const err = (
      (await page
        .locator('[data-ke="auth-error"]')
        .innerText()
        .catch(() => "")) || ""
    ).trim();
    if (err) throw new Error(err);
    await page.waitForTimeout(250);
  }
  if (!/\/login\/?$/i.test(new URL(page.url()).pathname)) return;
  throw new Error(`still on ${page.url()}`);
}

/**
 * Real Better Auth session from the login form. Parent and daycare, English and French.
 * Login, reload, desk, messages, an unchanged Save details, and Save details.
 */
async function signOutFromMenu(page) {
  const prefix = new URL(page.url()).pathname.startsWith("/fr") ? "/fr" : "";
  await page.goto(new URL(`${prefix}/menu`, page.url()).href, {
    waitUntil: "domcontentloaded",
    timeout: timeoutMs,
  });
  const button = page.locator('[data-ke="menu-sign-out"]');
  await button.waitFor({ state: "visible", timeout: timeoutMs });
  await button.click();
  // N-37: sign-out lands on the sign-in page (/login or /fr/login), never Guest Explore.
  await page.waitForURL((url) => /^\/(fr\/)?login\/?$/.test(url.pathname), { timeout: timeoutMs });
}

async function openProfileAbout(page) {
  const about = page.locator('[data-ke="profile-edit-about"]');
  const edit = page.locator('[data-ke="profile-edit"]').first();
  if ((await about.count()) === 0) {
    await edit.click();
    const opened = await about
      .waitFor({ timeout: 8000 })
      .then(() => true)
      .catch(() => false);
    if (!opened) {
      const href = await edit.getAttribute("href");
      if (!href) throw new Error("profile edit link has no address");
      await page.goto(new URL(href, page.url()).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
    }
  }
  await about.waitFor({ timeout: timeoutMs });
}

async function openSupportCase(page, base, path, width) {
  await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
  await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded", timeout: timeoutMs });
  const caseText = page.getByText("This case is only for KidEase support staff");
  const shown = await caseText
    .waitFor({ state: "visible", timeout: timeoutMs })
    .then(() => true)
    .catch(() => false);
  const inbox = await page.locator('[data-ke="support-inbox"]').count();
  const marker = await page.locator('[data-ke="support-case"]').count();
  const label = `support-case-${width}${path.startsWith("/fr") ? "-fr" : ""}`;
  record(label, shown && inbox === 0 && marker > 0, { note: page.url() });
}

async function captureTourReadViews(page, base, item, tag) {
  const dir = join(dirname(outDir), "shots");
  mkdirSync(dir, { recursive: true });
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: width === 390 ? 844 : 900 });
    if (item.role === "parent") {
      const tourPath = item.locale === "fr" ? "/fr/parent?tab=requests" : "/parent?tab=requests";
      await page.goto(new URL(tourPath, base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      const tour = page.locator("#tour-e2e-eng-tour");
      await tour.waitFor({ timeout: timeoutMs });
      await tour.scrollIntoViewIfNeeded();
      if (!(await pageIsQuiet(page)))
        throw new Error("Tour screenshot did not reach the synthetic view");
      await page.screenshot({
        path: join(dir, `tour-read-${tag}-tours-${width}.png`),
        fullPage: false,
      });
    }
    const inboxPath = item.locale === "fr" ? `/fr${item.inbox}` : item.inbox;
    await page.goto(new URL(inboxPath, base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page
      .locator(item.role === "parent" ? '[data-ke="inbox-split"]' : '[data-ke="centre-inbox"]')
      .first()
      .waitFor({ timeout: timeoutMs });
    const thread = page.locator('[data-ke="inbox-row"][href*="/inbox/e2e-eng-thread"]');
    await thread.waitFor({ timeout: timeoutMs });
    await thread.scrollIntoViewIfNeeded();
    if (!(await pageIsQuiet(page)))
      throw new Error("Inbox screenshot did not reach the synthetic view");
    await page.screenshot({
      path: join(dir, `tour-read-${tag}-inbox-${width}.png`),
      fullPage: false,
    });
  }
  await page.setViewportSize({ width: 1280, height: 800 });
}

async function runSignedInSessions(page, base) {
  const context = page.context();
  await setFixture(context, base, { role: "parent" });
  await setFixture(context, base, { role: "provider", engagement: true });
  const cases = [
    {
      role: "parent",
      email: "e2e-parent@kidease.test",
      locale: "en",
      home: "/parent",
      inbox: "/inbox?view=family",
      account: "/account?tab=profile&section=profile&desk=parent",
      menu: "Menu",
    },
    {
      role: "parent",
      email: "e2e-parent@kidease.test",
      locale: "fr",
      home: "/parent",
      inbox: "/inbox?view=family",
      account: "/account?tab=profile&section=profile&desk=parent",
      menu: "Ouvrir le menu",
    },
    {
      role: "provider",
      email: "e2e-provider@kidease.test",
      locale: "en",
      home: "/provider",
      inbox: "/inbox?view=centre",
      account: "/account?tab=profile&section=profile&desk=provider",
      menu: "Menu",
    },
    {
      role: "provider",
      email: "e2e-provider@kidease.test",
      locale: "fr",
      home: "/provider",
      inbox: "/inbox?view=centre",
      account: "/account?tab=profile&section=profile&desk=provider",
      menu: "Ouvrir le menu",
    },
  ];
  for (const item of cases) {
    const tag = `${item.role}-${item.locale}`;
    try {
      await passwordLogin(page, base, item.email, item.locale);
      if (item.role === "parent") {
        const landed = new URL(page.url()).pathname.replace(/\/$/, "") || "/";
        const exploreOn = await page
          .locator('[data-ke="app-tab"][data-nav="explore"][aria-current="page"]')
          .count();
        record(
          `signed-in-explore-${item.locale}`,
          (landed === "/" || landed === "/fr") && exploreOn > 0,
          { note: page.url() },
        );
      }
      await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs });
      const reloaded = !/\/login\/?$/i.test(new URL(page.url()).pathname);
      record(`signed-in-reload-${tag}`, reloaded && (await pageIsQuiet(page)), {
        note: page.url(),
      });

      const barText = (
        (await page
          .locator('[data-ke="app-tab-bar"]')
          .innerText()
          .catch(() => "")) || ""
      ).replace(/\s+/g, " ");
      if (await websitePill(page)) {
        // The website (1024px and wider with a mouse): the menu pill replaces the bar's Menu/Me tab.
        const root = await openHeaderMenu(page);
        const signOutRow = await page.locator(`${root} [data-nav="sign-out"]:visible`).count();
        const accountRow = await page.locator(`${root} [data-nav="account"]:visible`).count();
        await page.keyboard.press("Escape");
        record(`signed-in-menu-${tag}`, signOutRow === 1 && accountRow === 1, {
          note: `pill sign-out=${signOutRow} account=${accountRow}`,
        });
      } else {
        record(`signed-in-menu-${tag}`, /\b(Menu|Me|Moi|Profile|Profil)\b/.test(barText), {
          note: barText || item.menu,
        });
      }

      const homeUrl = new URL(item.locale === "fr" ? `/fr${item.home}` : item.home, base).href;
      await gotoSettled(page, homeUrl);
      record(`signed-in-desk-${tag}`, !/\/login/i.test(page.url()) && (await pageIsQuiet(page)), {
        note: page.url(),
      });
      const deskSwitcher = page.locator('[data-ke="desk-switcher"], [data-ke="desk-switch-tab"]');
      const deskSwitchers = await deskSwitcher.count();
      await openAppMenu(page);
      const appMenu = page.locator(`main[data-ke="app-menu"][data-role="${item.role}"]`);
      await appMenu.waitFor({ timeout: timeoutMs });
      const drawerSwitchers = await appMenu.locator(deskSwitcher).count();
      await gotoSettled(page, new URL(item.locale === "fr" ? "/fr/menu" : "/menu", base).href);
      await page.locator('[data-ke="menu-sign-out"]:visible').waitFor({ timeout: timeoutMs });
      const menuSwitchers = await deskSwitcher.count();
      const deskCheck =
        item.role === "provider"
          ? "signed-in-no-desk-switch-provider"
          : "signed-in-no-desk-switch-parent";
      const menuCheck =
        item.role === "provider"
          ? "signed-in-no-desk-switch-provider-menu"
          : "signed-in-no-desk-switch-parent-menu";
      record(`${deskCheck}-${item.locale}`, deskSwitchers === 0 && drawerSwitchers === 0, {
        note: `desk=${deskSwitchers}, drawer=${drawerSwitchers}`,
      });
      record(`${menuCheck}-${item.locale}`, menuSwitchers === 0, { note: `menu=${menuSwitchers}` });
      await gotoSettled(page, homeUrl);
      if (tag === "parent-en" || tag === "provider-en") {
        const leaks = await page
          .locator(
            '[data-ke="guest-view"], [data-ke="view-as-picker"], [data-ke="test-listing-toggle"], [data-ke="site-health"], [data-ke="location-checker"], [data-ke="people-search"]',
          )
          .count();
        record(`operator-tools-hidden-${tag}`, leaks === 0, { note: `widgets ${leaks}` });
      }
      if (tag === "parent-en") {
        const shotDir = join(dirname(outDir), "shots");
        mkdirSync(shotDir, { recursive: true });
        await page.setViewportSize({ width: 1280, height: 900 });
        await page
          .screenshot({ path: join(shotDir, "signed-in-parent-1280.png"), fullPage: false })
          .catch(() => {});
        await page.setViewportSize({ width: 390, height: 844 });
        await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs }).catch(() => {});
        await page
          .screenshot({ path: join(shotDir, "signed-in-parent-390.png"), fullPage: false })
          .catch(() => {});
        await page.setViewportSize({ width: 1280, height: 800 });
        await openSupportCase(page, base, "/support/sc_e2e", 1280);
        await openSupportCase(page, base, "/support/sc_e2e", 390);
        await openSupportCase(page, base, "/fr/support/sc_e2e", 390);
      }

      await page.goto(new URL(item.inbox, base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      record(
        `signed-in-messages-${tag}`,
        !/\/login/i.test(page.url()) && (await pageIsQuiet(page)),
        { note: page.url() },
      );
      await captureTourReadViews(page, base, item, tag);
      record(`tour-read-screenshots-${tag}`, true, {
        note: "Synthetic tour/inbox views at 390 and 1280",
      });

      await page.goto(new URL(item.account, base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      const photo = await page
        .getByRole("link", {
          name: /sign in to add a photo|connectez-vous pour ajouter une photo/i,
        })
        .count();
      await openProfileAbout(page);
      const bioBox = page.locator("textarea").first();
      if (tag === "parent-en") {
        await page.waitForFunction(
          () => {
            const box = document.querySelector('[data-ke="profile-name-value"]');
            const text = box?.textContent?.trim() || "";
            return text.length > 0 && text !== "—";
          },
          { timeout: timeoutMs },
        );
        let rewroteSession = false;
        const watchUpdate = (req) => {
          if (req.url().includes("/update-user")) rewroteSession = true;
        };
        page.on("request", watchUpdate);
        let afterSave = page.url();
        try {
          await page.locator('[data-ke="account-save-details"]').click();
          await page
            .locator('[data-ke="success-toast"]')
            .waitFor({ state: "visible", timeout: timeoutMs });
          // The toast follows the contact save, before consent/profile work finishes.
          // Do not reload the edit URL while the successful save is still closing it.
          await waitUntilEditClosed(page);
          afterSave = page.url();
        } finally {
          page.off("request", watchUpdate);
        }
        const stayed = !/\/login/i.test(afterSave) && !rewroteSession;
        await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs });
        const editAgain = page.locator('[data-ke="profile-edit"]');
        const stillIn = await editAgain
          .waitFor({ state: "visible", timeout: timeoutMs })
          .then(() => !/\/login/i.test(page.url()))
          .catch(() => false);
        record(
          `signed-in-account-unchanged-${tag}`,
          stayed && stillIn && (await pageIsQuiet(page)),
          {
            note: `${page.url()} updateUser=${rewroteSession}`,
          },
        );
        if (!stayed || !stillIn) throw new Error(`unchanged save left ${page.url()}`);
      }
      await openProfileAbout(page);
      await page.locator('[data-ke="profile-edit-about"]').click();
      await bioBox.waitFor({ timeout: timeoutMs });
      const bio = `Saved ${tag} ${Date.now()}`;
      await bioBox.fill(bio);
      const saved = page.waitForResponse(
        (res) => {
          if (res.request().method() !== "POST" || !res.ok()) return false;
          return (res.request().postData() || "").includes(bio);
        },
        { timeout: timeoutMs },
      );
      await page.locator('[data-ke="account-save-details"]').click();
      await saved;
      await waitUntilEditClosed(page);
      await page.reload({ waitUntil: "domcontentloaded", timeout: timeoutMs });
      await openProfileAbout(page);
      await page.locator('[data-ke="profile-edit-about"]').click();
      await page.waitForFunction(
        (expected) => {
          const box = document.querySelector("textarea");
          return Boolean(box && box.value.includes(expected));
        },
        bio,
        { timeout: timeoutMs },
      );
      const kept = await page.locator("textarea").first().inputValue();
      record(
        `signed-in-account-${tag}`,
        photo === 0 && kept.includes(bio) && (await pageIsQuiet(page)),
        {
          note: `photo=${photo} bio=${kept.slice(0, 72)}`,
        },
      );
      if (item.role === "provider") {
        await captureCentreLeadWorkerView(page, base, item.locale);
        record(`tracker-worker-screenshots-${item.locale}`, true, {
          note: "Default-off Families page at 390 and 1280",
        });
      }
      if (tag === "parent-en") {
        await page.goto(new URL("/parent?tab=saved", base).href, {
          waitUntil: "domcontentloaded",
          timeout: timeoutMs,
        });
        const savedText = await page
          .locator("body")
          .innerText()
          .catch(() => "");
        const savedOk = !/something went wrong/i.test(savedText) && (await pageIsQuiet(page));
        record("signed-in-parent-saved", savedOk, { note: page.url() });
        await page.goto(new URL("/parent?tab=not-a-real-tab", base).href, {
          waitUntil: "domcontentloaded",
          timeout: timeoutMs,
        });
        await page
          .waitForFunction(() => !location.search.includes("not-a-real-tab"), {
            timeout: timeoutMs,
          })
          .catch(() => {});
        const badTab = await page
          .locator("body")
          .innerText()
          .catch(() => "");
        record(
          "signed-in-parent-bad-tab",
          !/something went wrong/i.test(badTab) &&
            !/not-a-real-tab/.test(page.url()) &&
            (await pageIsQuiet(page)),
          {
            note: page.url(),
          },
        );
        await page.goto(new URL("/account?tab=profile&section=alerts&desk=parent", base).href, {
          waitUntil: "domcontentloaded",
          timeout: timeoutMs,
        });
        const summary = page.locator('[data-ke="alert-settings-summary"]');
        await summary.waitFor({ state: "visible", timeout: timeoutMs });
        const summaryText = ((await summary.innerText()) || "").trim();
        const openAttr = await page.locator('[data-ke="alert-settings"]').getAttribute("open");
        record(
          "signed-in-alert-summary",
          openAttr != null && /^\d+ of \d+ alerts on$/.test(summaryText),
          {
            note: summaryText,
          },
        );
        await signOutFromMenu(page);
        await passwordLogin(page, base, item.email, item.locale);
        const lead = (
          (await page
            .locator('[data-ke="login-lead"]')
            .innerText()
            .catch(() => "")) || ""
        ).trim();
        const backIn = !/\/login/i.test(page.url()) && !/opening your desk/i.test(lead);
        record(`signed-in-again-${tag}`, backIn && (await pageIsQuiet(page)), {
          note: `${page.url()} lead=${lead}`,
        });
        if (!backIn) throw new Error(`sign-in hung on ${page.url()} ${lead}`);
      }
    } catch (err) {
      record(`signed-in-${tag}`, false, { note: err instanceof Error ? err.message : String(err) });
    }
  }
  try {
    await setFixture(page.context(), base, { role: "government" });
    await page.setViewportSize({ width: 390, height: 844 });
    await gotoSettled(page, new URL("/?app=1", base).href);
    const govTabs = page.locator('[data-ke="app-tab-bar"][data-bar="government"] > div');
    await govTabs.waitFor({ state: "visible", timeout: timeoutMs });
    for (const [pose, width, height] of [
      ["phone", 390, 844],
      ["tablet-portrait", 820, 1180],
      ["tablet-wide", 960, 800],
      ["phone-return", 390, 844],
    ]) {
      await page.setViewportSize({ width, height });
      const layout = await govTabs.evaluate((bar) => {
        const tabs = [...bar.querySelectorAll('[data-ke="app-tab"]')];
        const { display, gridTemplateColumns } = getComputedStyle(bar);
        const boxes = tabs.map((tab) => tab.getBoundingClientRect());
        const frame = bar.getBoundingClientRect();
        return {
          display,
          columns: gridTemplateColumns.split(" ").length,
          ids: tabs.map((tab) => tab.getAttribute("data-nav")).join(","),
          touchTargets: boxes.every((box) => box.width >= 44 && box.height >= 44),
          centered:
            boxes.length > 0 &&
            Math.abs(boxes[0].left - frame.left - (frame.right - boxes.at(-1).right)) <= 1,
          stacked: boxes.every((box, i) => i === 0 || box.top >= boxes[i - 1].bottom),
        };
      });
      record(
        `gov-app-tabs-${pose}`,
        layout.ids === "overview,centres,inspections,reports,menu" &&
          layout.touchTargets &&
          layout.display === "grid" &&
          layout.columns === 5 &&
          layout.centered &&
          !layout.stacked,
        { note: JSON.stringify(layout) },
      );
    }
    for (const width of [1280, 820, 390]) {
      await page.setViewportSize({ width, height: width < 500 ? 844 : 900 });
      await page.goto(new URL("/gov", base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      const menu = await page.locator('[data-ke="gov-menu"]').count();
      const shell = await page.locator('[data-ke="app-tab-bar"]').count();
      const heading = (
        (await page
          .locator('[data-ke="gov-heading"]')
          .innerText()
          .catch(() => "")) || ""
      ).trim();
      if (!heading) {
        record(`gov-width-${width}`, menu === 0, { note: "desk gated" });
        continue;
      }
      const tasks = await page.locator('[data-ke="gov-task"]').count();
      record(
        `gov-width-${width}`,
        menu === 0 && shell > 0 && tasks === 5 && heading === "Overview",
        { note: `${page.url()} tasks=${tasks} ${heading}` },
      );
    }
    const deskOpen = await page.locator('[data-ke="gov-menu"]').count();
    for (const blocked of ["/admin", "/provider", "/parent"]) {
      if (deskOpen === 0) {
        record(`gov-blocked-${blocked.slice(1)}`, true, { note: "no gov session" });
        continue;
      }
      await page.goto(new URL(blocked, base).href, {
        waitUntil: "domcontentloaded",
        timeout: timeoutMs,
      });
      const path = new URL(page.url()).pathname;
      const stayed = path === blocked || path.startsWith(`${blocked}/`);
      record(`gov-blocked-${blocked.slice(1)}`, !stayed, { note: page.url() });
    }
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto(new URL("/gov", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page
      .waitForURL((url) => !url.pathname.startsWith("/gov"), { timeout: timeoutMs })
      .catch(() => {});
    const govPath = new URL(page.url()).pathname;
    const govHidden = !govPath.startsWith("/gov") && !govPath.startsWith("/fr/gov");
    record("gov-dashboard", govHidden, { note: page.url() });
    await page.goto(new URL("/gov/login", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page
      .waitForURL((url) => !url.pathname.includes("/gov"), { timeout: timeoutMs })
      .catch(() => {});
    record("gov-login", !new URL(page.url()).pathname.includes("/gov"), { note: page.url() });
    await page.goto(new URL("/vacancy-index", base).href, {
      waitUntil: "domcontentloaded",
      timeout: timeoutMs,
    });
    await page
      .waitForURL((url) => !url.pathname.includes("vacancy-index"), { timeout: timeoutMs })
      .catch(() => {});
    record("vacancy-index-hidden", !page.url().includes("vacancy-index"), { note: page.url() });
  } catch (err) {
    record("gov-dashboard", false, { note: err instanceof Error ? err.message : String(err) });
  }
}

/** Safari on macOS crashed search and saved when a licence timestamp was a Date. */
async function runWebkitSearchGuard(base) {
  const engine = await webkit.launch({ headless: true });
  const crashes = [];
  try {
    const context = await engine.newContext({
      viewport: { width: 1280, height: 800 },
      userAgent:
        "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.6 Safari/605.1.15",
    });
    const page = await context.newPage();
    page.on("pageerror", (err) => crashes.push(String(err?.message || err)));
    async function quiet(path) {
      crashes.length = 0;
      const url = new URL(path, base).href;
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
          break;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (attempt === 1 || !/interrupted by another navigation/i.test(message)) throw err;
          await page.waitForLoadState("domcontentloaded").catch(() => {});
        }
      }
      await page
        .locator(
          '[data-ke="safe-error"], [data-ke="search-count"], [data-ke="search-result-list"], [data-ke="parent-identity"], [data-ke="saved-fallback"]',
        )
        .first()
        .waitFor({ timeout: timeoutMs })
        .catch(() => {});
      await page.waitForTimeout(1500);
      const text =
        (await page
          .locator("body")
          .innerText()
          .catch(() => "")) || "";
      const safe = await page.locator('[data-ke="safe-error"]').count();
      const fallback = await page.locator('[data-ke="saved-fallback"]').count();
      const threw = crashes.some((message) =>
        /trim is not a function|something went wrong/i.test(message),
      );
      return {
        ok:
          safe === 0 &&
          fallback === 0 &&
          !/Something went wrong|Une erreur est survenue/i.test(text) &&
          !threw,
        note: `${page.url()} safe=${safe} fallback=${fallback} ${crashes[0] || ""}`.trim(),
      };
    }
    async function openOk(path) {
      crashes.length = 0;
      const url = new URL(path, base).href;
      let response = null;
      // Home can start one asset-recovery reload. That reload must not fail the next page.
      for (let attempt = 0; attempt < 2; attempt += 1) {
        try {
          response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
          break;
        } catch (err) {
          const message = err instanceof Error ? err.message : String(err);
          if (attempt === 1 || !/interrupted by another navigation/i.test(message)) throw err;
          await page.waitForLoadState("domcontentloaded").catch(() => {});
        }
      }
      await page.waitForTimeout(400);
      const text =
        (await page
          .locator("body")
          .innerText()
          .catch(() => "")) || "";
      const threw = crashes.some((message) =>
        /trim is not a function|something went wrong/i.test(message),
      );
      const status = response?.status() ?? 0;
      return {
        ok:
          status > 0 &&
          status < 500 &&
          !/Something went wrong|Une erreur est survenue/i.test(text) &&
          !threw,
        note: `${status} ${page.url()} ${crashes[0] || ""}`.trim(),
      };
    }
    for (const [name, path] of [
      ["webkit-home", "/"],
      ["webkit-login", "/login"],
      ["webkit-signup", "/signup"],
    ]) {
      const opened = await openOk(path);
      record(name, opened.ok, { note: opened.note });
    }
    const edmonton = await quiet("/search?q=Edmonton%2C+AB");
    record("webkit-search-edmonton", edmonton.ok, { note: edmonton.note });
    const winnipeg = await quiet("/search?q=Winnipeg%2C+MB");
    record("webkit-search-winnipeg", winnipeg.ok, { note: winnipeg.note });
    const listingHref = await page
      .locator('a[href*="/daycare/"]:not([href*="/daycare/city"])')
      .first()
      .getAttribute("href")
      .catch(() => "");
    if (listingHref) {
      const listing = await openOk(listingHref);
      record("webkit-listing", listing.ok, { note: listing.note });
    } else {
      record("webkit-listing", false, { note: "no listing link" });
    }
    try {
      const seeded = await setFixture(context, base, { role: "parent" });
      await pinWebkitE2eSession(context, base, seeded);
    } catch (err) {
      record("webkit-parent-saved", false, {
        note: err instanceof Error ? err.message : String(err),
      });
      return;
    }
    const saved = await quiet("/parent?tab=saved");
    const onParent = new URL(page.url()).pathname === "/parent";
    record("webkit-parent-saved", saved.ok && onParent, { note: saved.note });
  } finally {
    await engine.close();
  }
}

let browser = null;
// One check must not sit for 50 minutes. The step limit in CI is the backstop.
const suiteTimer = setTimeout(
  () => {
    console.error("[e2e] FAIL  suite — stopped after 40 minutes");
    process.exit(1);
  },
  Number(process.env.E2E_SUITE_MS || 40 * 60 * 1000),
);
suiteTimer.unref();
try {
  if (args.startPreview && !args.explicitUrl) {
    startPreview();
    await waitForOrigin(origin, Number(process.env.E2E_PREVIEW_WAIT_MS || 90000));
  } else {
    await waitForOrigin(origin, Number(process.env.E2E_PREVIEW_WAIT_MS || 15000)).catch((err) => {
      if (args.requireServer || args.explicitUrl) throw err;
      throw err;
    });
  }

  const base = origin.endsWith("/") ? origin : `${origin}/`;

  browser = await chromium.launch({
    headless: true,
    args: ["--no-sandbox", "--disable-dev-shm-usage"],
  });
  let page = await browser.newPage({ viewport: { width: 1280, height: 800 } });

  // CI retries a failed shard once (Playwright retries=1). A pass on the
  // second attempt is reported as flaky and does not fail the job.
  // The preview's PGLite database lives in the preview process, so a retry
  // starts a new preview. Otherwise the second pass sees rows from the first.
  const retries = args.desktopVisualOnly ? 0 : ciPlaywrightRetries(process.env);
  let flakyNames = [];
  let pendingFlaky = [];
  let lastSplit = { failed: [], quarantined: [] };
  for (let attempt = 1; attempt <= retries + 1; attempt += 1) {
    if (attempt > 1 && args.startPreview && !args.explicitUrl) {
      await restartPreview();
      await page.close().catch(() => {});
      page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    }
    results.length = 0;
    await page
      .context()
      .clearCookies()
      .catch(() => {});
    try {
      if (args.signedIn) {
        await runSignedInSessions(page, base);
      } else if (args.desktopVisualOnly) {
        const appStores = await captureAppStoreAvailability(
          browser,
          base,
          join(root, "artifacts/e2e/desktop-actual/app-store-availability"),
        );
        record("app-store-availability", appStores.skipped || appStores.captures === 16, {
          note: appStores.skipped
            ? appStores.reason
            : "EN/FR, 390/1280, classic/clean, light/dark; actual public routes",
        });
        const desktopProblems = await runDesktopVisualPass(browser, base);
        record("desktop-visual", desktopProblems.length === 0, {
          note: desktopProblems.length ? desktopProblems.slice(0, 6).join(" | ") : "1280 to 2560",
        });
      } else {
        if (smokeGroupSelected(args, "public")) {
          const homeResp = await page.goto(new URL(SMOKE_PATHS.home, base).href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          await page
            .getByRole("heading", { level: 1, name: /Find licensed daycares near you/i })
            .waitFor({
              timeout: timeoutMs,
            });
          const home = homepageLooksLive({
            title: await page.title(),
            bodyText: await page
              .locator("body")
              .innerText()
              .catch(() => ""),
            status: homeResp?.status() ?? 0,
          });
          await page
            .screenshot({ path: join(dirname(outDir), "home.png"), fullPage: false })
            .catch(() => {});
          record("homepage", home.ok, { note: home.reason, status: homeResp?.status() ?? 0 });

          await singleSearchSmoke(page, base);
          await responsiveSearchTopSmoke(browser, base);
          await clientHandlerSmoke(page, base);
          await radiusLabelSmoke(page, base);
          await rankingSortSmoke(page, base);
          await laptopSplitMapPinsSmoke(browser, base);
          await frenchCityHubSmoke(page, base);
          await frenchChromeSmoke(page, base);
          if (args.startPreview && !args.explicitUrl) await daycareLicensingSmoke(browser, base);

          const healthResp = await page.request
            .get(new URL(HEALTH_SMOKE_PATH, base).href)
            .catch(() => null);
          const healthBody = (await healthResp?.text().catch(() => "")) || "";
          const health = classifyPublicHealth({
            status: healthResp?.status() ?? 0,
            bodyText: healthBody,
          });
          record("api-health", health.ok, {
            note: health.kind === "ok" ? health.kind : health.reason,
            status: healthResp?.status() ?? 0,
          });

          await page
            .context()
            .clearCookies()
            .catch(() => {});
          await page
            .context()
            .addCookies([{ name: "kidease-locale", value: "en", url: base }])
            .catch(() => {});
          await page
            .evaluate(() => {
              sessionStorage.clear();
              localStorage.clear();
            })
            .catch(() => {});
          const loginResp = await page.goto(new URL(SMOKE_PATHS.login, base).href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          await page
            .getByRole("heading", { level: 1, name: /Sign in/i })
            .waitFor({ timeout: timeoutMs });
          const email = page.locator('input[type="email"]');
          await email.waitFor({ timeout: timeoutMs });
          const login = loginPageLooksLive({
            title: await page.title(),
            bodyText: await page
              .locator("body")
              .innerText()
              .catch(() => ""),
            hasEmail: (await email.count()) > 0,
            status: loginResp?.status() ?? 0,
          });
          await page
            .screenshot({ path: join(dirname(outDir), "login.png"), fullPage: false })
            .catch(() => {});
          record("login", login.ok, { note: login.reason, status: loginResp?.status() ?? 0 });
          const robotsMeta = await page
            .locator('meta[name="robots"]')
            .evaluateAll((nodes) =>
              nodes.map((node) => node.getAttribute("content") || "").join(" "),
            )
            .catch(() => "");
          const loginHtml = /noindex/i.test(robotsMeta) ? "" : await page.content().catch(() => "");
          const robots = `${robotsMeta}\n${loginHtml}`;
          record("login-noindex", /noindex/i.test(robots), { note: robotsMeta || "html" });
          const jobsResp = await page.goto(new URL("/jobs", base).href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          const jobsText = await page
            .locator("body")
            .innerText()
            .catch(() => "");
          const jobsCheck = gapJobsPageOk({ status: jobsResp?.status() ?? 0, bodyText: jobsText });
          const overflow = async () =>
            page.evaluate(
              () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1,
            );
          const wideOverflow = await overflow();
          await page.setViewportSize({ width: 390, height: 844 });
          const narrowOverflow = await overflow();
          await page.setViewportSize({ width: 1280, height: 800 });
          record("gap-jobs", jobsCheck.ok && !wideOverflow && !narrowOverflow, {
            note: jobsCheck.ok ? "390 and 1280" : jobsCheck.reason,
            status: jobsResp?.status() ?? 0,
          });
          for (const privatePath of [
            "/signup",
            "/forgot-password",
            "/reset-password",
            "/offer/e2e-token",
            "/sign/e2e-id",
          ]) {
            const resp = await page.request.get(new URL(privatePath, base).href).catch(() => null);
            const html = (await resp?.text().catch(() => "")) || "";
            record(
              `noindex:${privatePath}`,
              (resp?.status() ?? 500) < 500 && /noindex/i.test(html),
              {
                note: String(resp?.status() ?? 0),
                status: resp?.status() ?? 0,
              },
            );
          }
          for (const closedPath of [
            "/gov",
            "/gov/login",
            "/fr/gov/login",
            "/vacancy-index",
            "/fr/vacancy-index",
          ]) {
            const resp = await page.request.get(new URL(closedPath, base).href).catch(() => null);
            const status = resp?.status() ?? 0;
            let finalPath = closedPath;
            try {
              finalPath = new URL(resp?.url() || closedPath, base).pathname;
            } catch {
              finalPath = closedPath;
            }
            const left =
              status < 500 &&
              !finalPath.startsWith("/gov") &&
              !finalPath.startsWith("/fr/gov") &&
              !finalPath.includes("vacancy-index");
            record(`closed:${closedPath}`, left, { note: `${status} ${finalPath}`, status });
          }
          const seedResp = await page.request
            .get(new URL("/api/e2e-seed", base).href)
            .catch(() => null);
          const seedBody = (await seedResp?.text().catch(() => "")) || "";
          record(
            "e2e-seed-get-404",
            (seedResp?.status() ?? 0) === 404 && !/<html/i.test(seedBody),
            {
              note: seedBody.slice(0, 80),
              status: seedResp?.status() ?? 0,
            },
          );
          // India switch closed (every deployment today): the India paths are the normal 404.
          for (const indiaPath of ["/in", "/in/tours", "/in/centres/syn-blr-a", "/in?hl=kn"]) {
            const indiaResp = await page.request
              .get(new URL(indiaPath, base).href)
              .catch(() => null);
            const indiaBody = (await indiaResp?.text().catch(() => "")) || "";
            record(
              `india-closed-404:${indiaPath}`,
              (indiaResp?.status() ?? 0) === 404 && !/data-market="IN"|india-shell/.test(indiaBody),
              {
                note: indiaBody.slice(0, 80),
                status: indiaResp?.status() ?? 0,
              },
            );
          }
          await page.goto(new URL("/search", base).href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          const searchUrl = page.url();
          const searchText = await page
            .locator("body")
            .innerText()
            .catch(() => "");
          const neutral = /daycares across canada/i.test(searchText) || !/[?&]q=/.test(searchUrl);
          record(
            "search-no-winnipeg-default",
            !/winnipeg/i.test(searchUrl) && neutral && (await pageIsQuiet(page)),
            {
              note: searchUrl,
            },
          );
          await page.goto(new URL("/search?q=qa-test-daycare-listing-zitu", base).href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          const zituLinks = await page
            .locator('a[href*="/daycare/qa-test-daycare-listing-zitu"]')
            .count();
          record("qa-zitu-not-public", zituLinks === 0 && (await pageIsQuiet(page)), {
            note: `links ${zituLinks}`,
          });
          await page.setViewportSize({ width: 390, height: 844 });
          await page
            .screenshot({ path: join(dirname(outDir), "search-canada-390.png"), fullPage: false })
            .catch(() => {});
          await page.setViewportSize({ width: 1280, height: 800 });
          await page
            .screenshot({ path: join(dirname(outDir), "search-canada-1280.png"), fullPage: false })
            .catch(() => {});

          const adminResp = await page.goto(new URL(SMOKE_PATHS.admin, base).href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          await page
            .getByText(/page not found/i)
            .first()
            .waitFor({ timeout: timeoutMs })
            .catch(() => {});
          const adminBody = await page
            .locator("body")
            .innerText()
            .catch(() => "");
          const adminGate = classifyAdminGate({
            finalUrl: page.url(),
            status: adminResp?.status() ?? 0,
            bodyText: adminBody,
            locationHeader: adminResp?.headers()?.location ?? "",
          });
          await page
            .screenshot({ path: join(dirname(outDir), "admin.png"), fullPage: false })
            .catch(() => {});
          record("admin-guest-gate", adminGate.ok, {
            note: adminGate.kind === "unknown" ? adminGate.reason : adminGate.kind,
            status: adminResp?.status() ?? 0,
            url: page.url(),
          });

          await adminHttpGate(base);

          const parentResp = await page.goto(new URL(SMOKE_PATHS.parent, base).href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          await page.waitForURL(/\/login|\/parent/i, { timeout: timeoutMs }).catch(() => {});
          const parentBody = await page
            .locator("body")
            .innerText()
            .catch(() => "");
          const parentGate = classifyParentGuestGate({
            finalUrl: page.url(),
            status: parentResp?.status() ?? 0,
            bodyText: parentBody,
            locationHeader: parentResp?.headers()?.location ?? "",
          });
          await page
            .screenshot({ path: join(dirname(outDir), "parent-guest.png"), fullPage: false })
            .catch(() => {});
          record("parent-guest-gate", parentGate.ok, {
            note:
              parentGate.kind === "unknown" || parentGate.kind === "open"
                ? parentGate.reason
                : parentGate.kind,
            status: parentResp?.status() ?? 0,
            url: page.url(),
          });

          const providerResp = await page.goto(new URL(SMOKE_PATHS.provider, base).href, {
            waitUntil: "domcontentloaded",
            timeout: timeoutMs,
          });
          const providerBody = await page
            .locator("body")
            .innerText()
            .catch(() => "");
          const providerGate = classifyProviderGuestGate({
            finalUrl: page.url(),
            status: providerResp?.status() ?? 0,
            bodyText: providerBody,
            locationHeader: providerResp?.headers()?.location ?? "",
          });
          await page
            .screenshot({ path: join(dirname(outDir), "provider-guest.png"), fullPage: false })
            .catch(() => {});
          record("provider-guest-gate", providerGate.ok, {
            note:
              providerGate.kind === "unknown" || providerGate.kind === "open"
                ? providerGate.reason
                : providerGate.kind,
            status: providerResp?.status() ?? 0,
            url: page.url(),
          });

          for (const apiPath of ADMIN_API_SMOKE_PATHS) {
            const apiResp = await page.request.get(new URL(apiPath, base).href).catch(() => null);
            const apiStatus = apiResp?.status() ?? 0;
            const apiBody = (await apiResp?.text().catch(() => "")) || "";
            const apiGate = classifyAdminApiGate({
              status: apiStatus,
              locationHeader: apiResp?.headers()?.location ?? "",
              bodyText: apiBody,
              finalUrl: apiResp?.url() ?? "",
            });
            record(`admin-api-guest:${apiPath}`, apiGate.ok, {
              note:
                apiGate.kind === "unknown" || apiGate.kind === "open"
                  ? apiGate.reason
                  : apiGate.kind,
              status: apiStatus,
            });
          }

          if (args.browserSmoke) {
            await runBrowserSmoke(base);
          }
        }

        if (smokeGroupSelected(args, "role")) {
          await runRoleListingDiscoveryRegression(browser);
          await runRoleFixture(page, base);
        }
        if (smokeGroupSelected(args, "webkit")) {
          await runWebkitSearchGuard(base);
        }

        const firstWave = [];
        if (smokeGroupSelected(args, "ipad")) {
          firstWave.push(
            runIpadViewportPass(browser, base).then((ipadProblems) => {
              record("ipad-viewports", ipadProblems.length === 0, {
                note: ipadProblems.length ? ipadProblems.slice(0, 6).join(" | ") : `${7} sizes`,
              });
            }),
          );
        }
        if (smokeGroupSelected(args, "phone")) {
          firstWave.push(
            compactSurfaceSpacingSmoke(browser, base).then((problems) => {
              record("compact-surface-spacing", problems.length === 0, {
                note: problems.length ? problems.join(" | ") : "20 auth and guest Menu layouts",
              });
            }),
          );
          firstWave.push(
            runPhoneViewportPass(browser, base).then((phoneProblems) => {
              record("phone-viewports", phoneProblems.length === 0, {
                note: phoneProblems.length ? phoneProblems.slice(0, 8).join(" | ") : "iphone sizes",
              });
            }),
          );
          firstWave.push(
            runDeskShellPass(browser, base).then((shellProblems) => {
              record("desk-shell", shellProblems.length === 0, {
                note: shellProblems.length
                  ? shellProblems.slice(0, 8).join(" | ")
                  : "six desks, five sizes",
              });
            }),
          );
          firstWave.push(
            runMobileLayoutRegression(browser, base).then((layoutProblems) => {
              record("mobile-layout-390", layoutProblems.length === 0, {
                note: layoutProblems.length
                  ? layoutProblems.slice(0, 8).join(" | ")
                  : "390x844 single nav, no overflow",
              });
            }),
          );
          firstWave.push(
            runPhoneIssuePass(browser, base).then((issueProblems) => {
              record("phone-issues-390", issueProblems.length === 0, {
                note: issueProblems.length
                  ? issueProblems.slice(0, 8).join(" | ")
                  : "390 photos, back chrome, privacy, map, help",
              });
            }),
          );
        }
        if (smokeGroupSelected(args, "fold")) {
          firstWave.push(
            runFoldResizePass(browser, base).then((foldProblems) => {
              record("fold-resize", foldProblems.length === 0, {
                note: foldProblems.length ? foldProblems.slice(0, 8).join(" | ") : "live resize",
              });
            }),
          );
        }
        await Promise.all(firstWave);

        const secondWave = [];
        const stores = selectedStores(args, STORE_GROUP_NAMES);
        if (stores.length > 0) {
          secondWave.push(
            runStoreViewportPass(browser, base, stores).then((storeProblems) => {
              record("store-viewports", storeProblems.length === 0, {
                note: storeProblems.length
                  ? storeProblems.slice(0, 8).join(" | ")
                  : "android and windows",
              });
            }),
          );
        }
        if (smokeGroupSelected(args, "visual")) {
          secondWave.push(
            runDesktopVisualPass(browser, base).then((desktopProblems) => {
              record("desktop-visual", desktopProblems.length === 0, {
                note: desktopProblems.length
                  ? desktopProblems.slice(0, 6).join(" | ")
                  : "1280 to 2560",
              });
            }),
          );
        }
        await Promise.all(secondWave);
      }
    } catch (err) {
      record("suite", false, {
        note: err instanceof Error ? err.message.split("\n")[0] : String(err),
      });
    }

    lastSplit = splitSmokeResults(results, quarantineChecks);
    if (lastSplit.failed.length === 0 || attempt > retries) {
      if (attempt > 1 && lastSplit.failed.length === 0) flakyNames = pendingFlaky;
      break;
    }
    pendingFlaky = lastSplit.failed.map((row) => row.name);
    console.log(`[e2e] retry ${attempt}/${retries} after: ${pendingFlaky.join(", ")}`);
  }

  for (const row of lastSplit.quarantined) {
    console.log(`[e2e] QUARANTINE  ${row.name} — still failing, not blocking CI`);
  }
  if (flakyNames.length) {
    console.log(`[e2e] FLAKY  passed on retry: ${flakyNames.join(", ")}`);
  }
  const summaryFile = process.env.GITHUB_STEP_SUMMARY;
  if (summaryFile) {
    const lines = [];
    if (args.shard)
      lines.push(`Shard ${args.shard.index}/${args.shard.total} (${args.shard.groups.join(", ")})`);
    if (flakyNames.length) lines.push(`Flaky (passed on retry): ${flakyNames.join(", ")}`);
    if (lastSplit.quarantined.length) {
      lines.push(
        `Quarantined (not blocking): ${lastSplit.quarantined.map((row) => row.name).join(", ")}`,
      );
    }
    if (lines.length) writeFileSync(summaryFile, `${lines.join("\n")}\n`, { flag: "a" });
  }

  const failed = lastSplit.failed;
  const failedNames = failed.map((row) => row.name);
  const visualRow = results.find((row) => row.name === "desktop-visual");
  const blocks = visualCheckBlocks(process.env, failedNames, visualRow?.note || "");
  const outputFile = process.env.GITHUB_OUTPUT;
  if (outputFile && args.desktopVisualOnly) {
    const mismatch = failedNames.includes("desktop-visual");
    writeFileSync(outputFile, `visual_outcome=${mismatch ? "failure" : "success"}\n`, {
      flag: "a",
    });
  }
  if (!blocks && failedNames.includes("desktop-visual")) {
    console.log("[e2e] desktop-visual mismatch is reported and does not fail this pull request");
  }
  const verdict = {
    ok: failed.length === 0,
    origin,
    shard: args.shard ? `${args.shard.index}/${args.shard.total}` : null,
    flaky: flakyNames,
    quarantined: lastSplit.quarantined.map((row) => row.name),
    results,
    failed: failedNames,
  };
  writeFileSync(verdictPath, JSON.stringify(verdict, null, 2));
  console.log(JSON.stringify(verdict, null, 2));
  process.exitCode = failed.length === 0 || !blocks ? 0 : 1;
} catch (err) {
  const failure = { ok: false, origin, error: String(err?.message || err), results };
  try {
    writeFileSync(verdictPath, JSON.stringify(failure, null, 2));
  } catch {
    /* ignore */
  }
  console.error(JSON.stringify(failure, null, 2));
  process.exitCode = 1;
} finally {
  await browser?.close();
  stopPreview();
}
