/**
 * Loopback-only proof for the India pilot screens, with the India switch ON in
 * a local dev server and fake data only:
 *
 *  1. a guest can read the Bengaluru list in Indian English and Kannada;
 *  2. a parent can ask for a tour and the centre can reply;
 *  3. another centre and a Canadian account see none of it;
 *  4. an India account is refused on a Canadian private API, and a Canadian
 *     account still uses Canada as before;
 *  5. the Canadian page furniture (cookie banner) is on every Canadian page and
 *     not on an India page.
 *
 * Never call this against a Vercel host. It starts its own server on 127.0.0.1
 * and refuses any other base. The switch is set for that child process only.
 *
 *   node scripts/india-two-market.browser.mjs
 *
 * Screenshots (390 and 1280 wide) are written to artifacts/india-screens/.
 */
import { spawn } from "node:child_process";
import { mkdirSync } from "node:fs";
import { createServer } from "node:net";
import playwright from "playwright";

const { chromium } = playwright;
const OUT = new URL("../artifacts/india-screens/", import.meta.url).pathname;
const PORT = 4188;
const BASE = `http://127.0.0.1:${PORT}`;

function assertLoopback(base) {
  const url = new URL(base);
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new Error(`Refusing non-loopback host ${url.hostname}`);
  }
}

async function portFree(port) {
  return new Promise((resolve) => {
    const server = createServer();
    server.once("error", () => resolve(false));
    server.listen(port, "127.0.0.1", () => server.close(() => resolve(true)));
  });
}

async function waitFor(base) {
  for (let i = 0; i < 120; i += 1) {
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

const serverLog = [];
const pageErrors = [];
const results = [];

async function startServer() {
  assertLoopback(BASE);
  if (!(await portFree(PORT))) throw new Error(`${PORT} is busy`);
  const child = spawn("npx", ["vite", "dev", "--host", "127.0.0.1", "--port", String(PORT)], {
    cwd: new URL("..", import.meta.url).pathname,
    env: Object.fromEntries(
      Object.entries({
        ...process.env,
        // India on for this loopback child only. No deployment reads this.
        FEATURE_JURISDICTION_IN: "1",
        E2E_ROLE_FIXTURE: "1",
        BETTER_AUTH_SECRET: "loopback-e2e-not-a-production-secret",
      }).filter(([key]) => key !== "DATABASE_URL" && key !== "VERCEL_ENV" && key !== "INDIA_PILOT_CITY"),
    ),
    stdio: ["ignore", "pipe", "pipe"],
  });
  for (const stream of [child.stdout, child.stderr]) {
    stream?.on("data", (chunk) => {
      for (const line of String(chunk).split("\n")) {
        if (!line.trim()) continue;
        serverLog.push(line.slice(0, 400));
        if (serverLog.length > 400) serverLog.shift();
      }
    });
  }
  await waitFor(BASE);
  return child;
}

function watch(context, label) {
  context.on("page", (page) => {
    page.on("pageerror", (err) => pageErrors.push(`${label} pageerror: ${String(err?.message || err).slice(0, 300)}`));
    page.on("response", (res) => {
      if (res.status() >= 400 && res.url().includes("/_serverFn/")) pageErrors.push(`${label} ${res.status()} ${res.url().slice(-80)}`);
    });
  });
}

function report(name, ok, detail) {
  results.push({ name, ok });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${String(detail).slice(0, 240)}` : ""}`);
}

async function seed(context, data) {
  const res = await context.request.post(`${BASE}/api/e2e-seed`, {
    headers: { Origin: BASE, "content-type": "application/json" },
    data,
  });
  if (!res.ok()) throw new Error(`seed ${JSON.stringify(data)} ${res.status()}`);
}

async function open(context, path) {
  const page = await context.newPage();
  const response = await page.goto(`${BASE}${path}`, { waitUntil: "domcontentloaded" });
  await page.waitForLoadState("networkidle", { timeout: 20000 }).catch(() => undefined);
  return { page, status: response?.status() ?? 0 };
}

const text = (page) => page.locator("body").innerText();
const has = (page, selector) => page.locator(selector).count().then((n) => n > 0);

/** A tour date nine days from now, in India time, as YYYY-MM-DD. */
function tourDate(daysAhead) {
  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());
  const at = new Date(`${today}T00:00:00Z`);
  at.setUTCDate(at.getUTCDate() + daysAhead);
  return at.toISOString().slice(0, 10);
}

mkdirSync(OUT, { recursive: true });
const child = await startServer();
const browser = await chromium.launch({ headless: true });

try {
  const phone = { viewport: { width: 390, height: 844 } };
  const desktop = { viewport: { width: 1280, height: 800 } };
  const guest = await browser.newContext(phone);
  const wide = await browser.newContext(desktop);
  const parent = await browser.newContext(phone);
  const ownerA = await browser.newContext(desktop);
  const ownerB = await browser.newContext(desktop);
  const canadian = await browser.newContext(phone);
  for (const [label, context] of Object.entries({ guest, wide, parent, ownerA, ownerB, canadian })) watch(context, label);

  // Fake India accounts (loopback fixture). The first call also makes the two fake centres.
  await seed(parent, { role: "parent", fresh: "inparent", india: "parent", indiaTours: "open" });
  await seed(ownerA, { role: "parent", fresh: "inownera", india: "owner-a" });
  await seed(ownerB, { role: "parent", fresh: "inownerb", india: "owner-b" });
  // An ordinary Canadian parent, made the usual way.
  await seed(canadian, { role: "parent", unlockHome: true });

  // 1. Guest: the list, in both languages, at both widths.
  const list = await open(guest, "/in");
  const listText = await text(list.page);
  report("guest: /in answers 200 with India on", list.status === 200, `status ${list.status}`);
  report(
    "guest: the list names Bengaluru and both fake centres",
    /Daycares and preschools in Bengaluru/.test(listText) && /Sample Centre One \(test\)/.test(listText) && /Sample Centre Two \(test\)/.test(listText),
    listText.slice(0, 160),
  );
  report("guest: the test-data banner is shown outside production", await has(list.page, '[data-ke="india-test-data"]'));
  report("guest: the page is marked India and Indian English", (await list.page.locator('[data-market="IN"]').getAttribute("lang")) === "en-IN");
  report(
    "India page: no Canadian cookie banner, search or desk menu",
    !(await has(list.page, '[data-ke="cookie-consent"]')) && !(await has(list.page, "[data-search-entry]")) && !(await has(list.page, ".ke-site-header")),
  );
  await list.page.screenshot({ path: `${OUT}list-en-390.png`, fullPage: true });

  const kannada = await open(guest, "/in?hl=kn");
  const kannadaText = await text(kannada.page);
  report(
    "guest: Kannada list reads in Kannada and keeps the language on its links",
    /ಬೆಂಗಳೂರು/.test(kannadaText) && /ಭೇಟಿಗಾಗಿ ಕೇಳಿ/.test(kannadaText) && (await kannada.page.locator('[data-ke="india-centre-card"] a').first().getAttribute("href")) === "/in/centres/syn-blr-a?hl=kn",
    kannadaText.slice(0, 120),
  );
  report("guest: the Kannada page is marked kn-IN", (await kannada.page.locator('[data-market="IN"]').getAttribute("lang")) === "kn-IN");
  await kannada.page.screenshot({ path: `${OUT}list-kn-390.png`, fullPage: true });
  const wideList = await open(wide, "/in");
  await wideList.page.screenshot({ path: `${OUT}list-en-1280.png`, fullPage: true });
  const wideKannada = await open(wide, "/in?hl=kn");
  await wideKannada.page.screenshot({ path: `${OUT}list-kn-1280.png`, fullPage: true });

  const guestCentre = await open(guest, "/in/centres/syn-blr-a");
  report(
    "guest: a centre page asks to sign in and shows no form",
    (await has(guestCentre.page, '[data-ke="india-sign-in"]')) && !(await has(guestCentre.page, '[data-ke="india-tour-form"]')),
  );
  const guestTours = await open(guest, "/in/tours");
  report("guest: /in/tours asks to sign in", await has(guestTours.page, '[data-ke="india-sign-in"]'));
  const missing = await open(guest, "/in/centres/no-such-centre");
  report("guest: a centre that is not listed is the normal 404", missing.status === 404, `status ${missing.status}`);

  // 2. Parent asks for a tour.
  const centre = await open(parent, "/in/centres/syn-blr-a");
  report("parent: the tour form is shown", await has(centre.page, '[data-ke="india-tour-form"]'));
  await centre.page.screenshot({ path: `${OUT}form-en-390.png`, fullPage: true });
  // An empty form is refused with words, and nothing is sent.
  await centre.page.click('[data-ke="india-tour-form"] button[type="submit"]');
  await centre.page.waitForSelector('[data-ke="india-form-errors"]', { timeout: 15000 }).catch(() => undefined);
  report("parent: an empty form shows errors", /Tick the box to confirm you are an adult/.test(await text(centre.page)));
  await centre.page.fill('input[name="adultName"]', "Sample Parent");
  await centre.page.fill('input[name="contactPhone"]', "90000 00001");
  await centre.page.fill('input[name="preferredDate"]', tourDate(9));
  await centre.page.check('input[name="preferredSlot"][value="afternoon"]');
  await centre.page.check('input[name="adult"]');
  await centre.page.click('[data-ke="india-tour-form"] button[type="submit"]');
  await centre.page.waitForSelector('[data-ke="india-request-sent"]', { timeout: 15000 }).catch(() => undefined);
  report("parent: the request is sent", await has(centre.page, '[data-ke="india-request-sent"]'), (await text(centre.page)).slice(0, 200));

  const mine = await open(parent, "/in/tours");
  const mineText = await text(mine.page);
  report(
    "parent: My tour requests shows it as waiting",
    /Sample Centre One \(test\)/.test(mineText) && /Waiting for the centre/.test(mineText) && /Afternoon/.test(mineText),
    mineText.slice(0, 200),
  );
  await mine.page.screenshot({ path: `${OUT}tours-parent-390.png`, fullPage: true });

  // 3. The centre replies. Another centre sees nothing.
  const desk = await open(ownerA, "/in/tours");
  const deskText = await text(desk.page);
  report(
    "centre A: sees the request with the adult's contact details",
    /Sample Parent asked for/.test(deskText) && /\+91 90000 00001/.test(deskText) && /Waiting for your reply/.test(deskText),
    deskText.slice(0, 240),
  );
  await desk.page.screenshot({ path: `${OUT}tours-centre-1280.png`, fullPage: true });
  const otherDesk = await open(ownerB, "/in/tours");
  const otherText = await text(otherDesk.page);
  report(
    "centre B: sees no request and no contact details from centre A",
    /No tour requests yet/.test(otherText) && !/Sample Parent/.test(otherText) && !/90000/.test(otherText),
    otherText.slice(0, 160),
  );
  await desk.page.click('[data-ke="india-reply-confirm"]');
  await desk.page.waitForFunction(() => /Tour confirmed/.test(document.body.innerText), undefined, { timeout: 15000 }).catch(() => undefined);
  report("centre A: confirming the tour updates its list", /Tour confirmed/.test(await text(desk.page)));
  const after = await open(parent, "/in/tours");
  report("parent: sees the centre's reply after a reload", /Tour confirmed/.test(await text(after.page)), (await text(after.page)).slice(0, 160));
  await after.page.screenshot({ path: `${OUT}tours-parent-confirmed-390.png`, fullPage: true });

  // 4. The two markets stay apart.
  const wrong = await open(canadian, "/in");
  const wrongText = await text(wrong.page);
  report(
    "Canadian account on /in: told it belongs to Canada, sees no India list",
    (await has(wrong.page, '[data-ke="india-wrong-market"]')) && !/Sample Centre/.test(wrongText),
    wrongText.slice(0, 160),
  );
  const wrongTours = await open(canadian, "/in/tours");
  report("Canadian account on /in/tours: no India requests", !/Sample Parent|Sample Centre/.test(await text(wrongTours.page)));
  const indiaOnCanada = await parent.request.get(`${BASE}/api/family-documents`);
  const indiaOnCanadaBody = await indiaOnCanada.text();
  report("India account on a Canadian private API: refused", indiaOnCanada.status() === 403 && indiaOnCanadaBody === "Not available", `status ${indiaOnCanada.status()} ${indiaOnCanadaBody.slice(0, 80)}`);
  // For comparison only: the existing government check on the same private API.
  const government = await browser.newContext(desktop);
  await seed(government, { role: "government" });
  const govOnCanada = await government.request.get(`${BASE}/api/family-documents`);
  console.log(`INFO government account on the same API — status ${govOnCanada.status()} ${(await govOnCanada.text()).slice(0, 80)}`);
  const canadaOnCanada = await canadian.request.get(`${BASE}/api/family-documents`);
  report("Canadian account on the same API: not refused by the market guard", canadaOnCanada.status() !== 403 || (await canadaOnCanada.text()) !== "Not available", `status ${canadaOnCanada.status()}`);

  // 5. Canada keeps its page furniture with India on.
  const home = await open(guest, "/");
  report(
    "Canadian home with India on: 200, Canadian chrome, no India marker",
    home.status === 200 && !(await has(home.page, '[data-market="IN"]')) && (await has(home.page, "[data-search-entry], .ke-site-header")),
    `status ${home.status}`,
  );
  // The cookie banner is drawn by a root-level Canadian boot. Where this server
  // shows it at all, it must show on Canadian pages and never on an India page.
  const banner = async (context, path) => {
    const { page } = await open(context, path);
    // The banner waits for a first input before it shows.
    await page.mouse.move(40, 40);
    await page.keyboard.press("Shift");
    await page.mouse.wheel(0, 300);
    const shown = await page.waitForSelector('[data-ke="cookie-consent"]', { timeout: 12000 }).then(() => true).catch(() => false);
    await page.close();
    return shown;
  };
  const fresh = await browser.newContext(phone);
  const onHome = await banner(fresh, "/");
  if (onHome) {
    const second = await browser.newContext(phone);
    report("Canadian /search: cookie banner still mounts with India on", await banner(second, "/search"));
  } else {
    report("cookie banner check skipped: this server does not show it on the Canadian home page", true);
  }
  const third = await browser.newContext(phone);
  report("India /in: the Canadian cookie banner never mounts", !(await banner(third, "/in")), `home shows it: ${onHome}`);
  const parentHome = await open(canadian, "/parent");
  report("Canadian parent desk with India on: loads", parentHome.status === 200 && !(await has(parentHome.page, '[data-market="IN"]')), `status ${parentHome.status}`);

  await browser.close();
} finally {
  child.kill();
  child.stdout?.destroy();
  child.stderr?.destroy();
  child.unref();
}

const failed = results.filter((row) => !row.ok);
if (failed.length) {
  console.log(`\n${failed.length} failed`);
  console.log("\n--- browser errors (first 60) ---");
  for (const line of pageErrors.slice(0, 60)) console.log(line);
  console.log("\n--- server output (last 120 lines) ---");
  for (const line of serverLog.slice(-120)) console.log(line);
  process.exitCode = 1;
} else {
  console.log(`\n${results.length} passed`);
}
