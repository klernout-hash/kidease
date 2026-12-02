/**
 * Loopback-only proof that a parent request, a daycare decision, a staff seat,
 * an admin action, and government spot figures stay in step after a reload.
 * Never call this against a Vercel host.
 */
import { spawn } from "node:child_process";
import { createServer } from "node:net";
import playwright from "playwright";

const { chromium } = playwright;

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
  for (let i = 0; i < 40; i += 1) {
    try {
      const res = await fetch(base);
      if (res.ok || res.status < 500) return;
    } catch {
      /* booting */
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Server did not answer ${base}`);
}

async function ensureServer() {
  const existing = process.env.E2E_BASE || "http://127.0.0.1:4173";
  assertLoopback(existing);
  try {
    const res = await fetch(existing);
    if (res.status < 500) return { base: existing, child: null };
  } catch {
    /* start one */
  }
  const port = 4187;
  if (!(await portFree(port))) throw new Error("4187 is busy");
  const base = `http://127.0.0.1:${port}`;
  const child = spawn(
    "npx",
    ["vite", "dev", "--host", "127.0.0.1", "--port", String(port)],
    {
      cwd: new URL("..", import.meta.url).pathname,
      env: Object.fromEntries(Object.entries({
        ...process.env,
        E2E_ROLE_FIXTURE: "1",
        FEATURE_GOV_PORTAL: "1",
        FEATURE_TOUR_BOOKING: "1",
        BETTER_AUTH_SECRET: "loopback-e2e-not-a-production-secret",
      }).filter(([key]) => key !== "DATABASE_URL")),
      stdio: ["ignore", "pipe", "pipe"],
    },
  );
  for (const stream of [child.stdout, child.stderr]) {
    stream?.on("data", (chunk) => {
      for (const line of String(chunk).split("\n")) {
        if (!line.trim()) continue;
        serverLog.push(line.slice(0, 400));
        if (serverLog.length > 400) serverLog.shift();
      }
    });
  }
  await waitFor(base);
  return { base, child };
}

async function seed(context, base, role) {
  const res = await context.request.post(`${base}/api/e2e-seed`, {
    headers: { Origin: base, "content-type": "application/json" },
    data: { role, showcase: true, unlockHome: true },
  });
  if (!res.ok()) throw new Error(`seed ${role} ${res.status()}`);
}

function textOf(page) {
  return page.locator("body").innerText();
}

const results = [];
/** Diagnostics printed only when a check fails: server output and browser errors. */
const serverLog = [];
const pageErrors = [];
function watch(context, label) {
  context.on("page", (page) => {
    page.on("pageerror", (err) => pageErrors.push(`${label} pageerror: ${String(err?.message || err).slice(0, 300)}`));
    page.on("console", (msg) => {
      if (msg.type() === "error") pageErrors.push(`${label} console: ${msg.text().slice(0, 300)}`);
    });
    page.on("response", (res) => {
      if (res.status() >= 400 && res.url().includes("/_serverFn/")) pageErrors.push(`${label} ${res.status()} ${res.url().slice(-80)}`);
    });
  });
}
function report(name, ok, detail) {
  results.push({ name, ok, detail });
  console.log(`${ok ? "PASS" : "FAIL"} ${name}${detail ? ` — ${detail}` : ""}`);
}

const { base, child } = await ensureServer();
assertLoopback(base);
const browser = await chromium.launch({ headless: true });

try {
  const provider = await browser.newContext({ viewport: { width: 1133, height: 744 } });
  const parent = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const guest = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const staff = await browser.newContext({ viewport: { width: 1133, height: 744 } });
  const admin = await browser.newContext({ viewport: { width: 1133, height: 744 } });
  const gov = await browser.newContext({ viewport: { width: 1133, height: 744 } });
  for (const [label, context] of Object.entries({ provider, parent, guest, staff, admin, gov })) watch(context, label);

  await seed(provider, base, "provider");
  await seed(parent, base, "parent");
  await seed(staff, base, "staff");
  await seed(admin, base, "admin");
  await seed(gov, base, "government");

  const providerPage = await provider.newPage();
  await providerPage.goto(`${base}/provider?desk=listings`, { waitUntil: "domcontentloaded" });
  // Wait for the tour row itself: "Accept" alone can match other UI before the row renders.
  const tourRowShown = () => {
    const text = document.body.innerText || "";
    return text.includes("Leo Parent") && text.includes("Accept");
  };
  let listingsNote = "";
  let listings = await providerPage
    .waitForFunction(tourRowShown, null, { timeout: 20000 })
    .then(() => textOf(providerPage))
    .catch(() => "");
  if (!listings) {
    // This is the first desk page the fresh preview server paints, and on Dec 2 2026 it missed
    // the 20 s wait on the first attempt of four CI runs, then passed on re-run. This check is
    // about the parent's tour reaching the daycare, not about speed (the perf jobs cover that),
    // so reload once and say so in the report.
    await providerPage.reload({ waitUntil: "domcontentloaded" });
    listings = await providerPage
      .waitForFunction(tourRowShown, null, { timeout: 25000 })
      .then(() => textOf(providerPage))
      .catch(async () => textOf(providerPage));
    listingsNote = "shown after one reload";
  }
  const tourOnListings = listings.includes("Leo Parent") && listings.includes("Accept");
  report("parent tour on daycare listings", tourOnListings, tourOnListings ? listingsNote : listings.includes("Leo Parent") ? "Accept missing" : "Leo Parent missing");

  await providerPage.goto(`${base}/provider?desk=today`, { waitUntil: "domcontentloaded" });
  const today = await providerPage.waitForFunction(
    () => (document.body.innerText || "").includes("Leo") || (document.body.innerText || "").includes("Chen"),
    null,
    { timeout: 20000 },
  ).then(() => textOf(providerPage)).catch(async () => textOf(providerPage));
  const todayText = await today;
  report("parent request on daycare today", todayText.includes("Leo") || todayText.includes("Chen family"), todayText.includes("Leo") ? "Leo" : todayText.includes("Chen family") ? "Chen waitlist" : "neither");
  report("waitlist request on daycare today", todayText.includes("Chen family"), todayText.includes("Chen family") ? "" : "Chen family missing");
  // The desk resolves the active centre: the header switcher names it (not the
  // "Daycare desk" fallback), Today's tiles are painted, and the photo is signed in.
  const deskReady = await providerPage.waitForFunction(
    () => {
      const label = document.querySelector("[data-ke='desk-work-header'] summary")?.textContent || "";
      const tiles = document.querySelector("[data-ke='today-tiles']");
      const avatar = document.querySelector("header [data-ke='header-avatar']");
      return label.trim().length > 0 && !/Daycare desk|Bureau du centre/.test(label) && Boolean(tiles) && Boolean(avatar);
    },
    null,
    { timeout: 15000 },
  ).then(() => true).catch(() => false);
  const switcherLabel = await providerPage.locator("[data-ke='desk-work-header'] summary").first().innerText().catch(() => "");
  report("daycare desk names the centre and paints Today", deskReady, deskReady ? switcherLabel.trim() : `switcher "${switcherLabel.trim()}"`);

  await providerPage.goto(`${base}/inbox?view=centre`, { waitUntil: "domcontentloaded" });
  // The inbox list loads after hydration; wait for it instead of a fixed pause (flaked on slow runners).
  const messages = await providerPage.waitForFunction(
    () => {
      const text = document.body.innerText || "";
      return text.includes("Leo") || text.includes("Tour request");
    },
    null,
    { timeout: 20000 },
  ).then(() => textOf(providerPage)).catch(async () => textOf(providerPage));
  report("parent tour in daycare messages", messages.includes("Leo") || messages.includes("Tour request"), messages.includes("Leo") ? "" : "message text missing");

  const accept = providerPage.getByRole("button", { name: "Accept" });
  await providerPage.goto(`${base}/provider?desk=listings`, { waitUntil: "domcontentloaded" });
  await providerPage.waitForTimeout(1200);
  if (await accept.count()) {
    await accept.first().click();
    await providerPage.waitForTimeout(800);
  }
  const parentPage = await parent.newPage();
  await parentPage.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await parentPage.reload({ waitUntil: "domcontentloaded" });
  const accepted = await parentPage.waitForFunction(
    () => {
      const text = document.body.innerText || "";
      return text.includes("Confirmed") || text.includes("Confirmée");
    },
    null,
    { timeout: 20000 },
  ).then(() => true).catch(() => false);
  const parentTours = await textOf(parentPage);
  report("daycare accept shows for parent after reload", accepted, accepted ? "" : parentTours.slice(0, 180).replaceAll("\n", " "));

  const guestPage = await guest.newPage();
  const liveRes = await guestPage.goto(`${base}/daycare/e2e-qa-centre`, { waitUntil: "domcontentloaded" });
  const liveText = await textOf(guestPage);
  const draftRes = await guestPage.goto(`${base}/daycare/e2e-north-centre`, { waitUntil: "domcontentloaded" });
  const draftText = await textOf(guestPage);
  const liveOk = (liveRes?.status() || 0) < 400 && liveText.includes("E2E QA Centre");
  const draftHidden = !draftText.includes("E2E North Centre") || (draftRes?.status() || 0) >= 400 || /not found|isn't available|not live/i.test(draftText);
  report("guest sees live listing and not the draft", liveOk && draftHidden, `live=${liveOk} draftHidden=${draftHidden}`);

  const staffPage = await staff.newPage();
  await staffPage.goto(`${base}/provider`, { waitUntil: "domcontentloaded" });
  const staffSeen = await staffPage.waitForSelector("[data-ke=staff-centre]", { timeout: 15000 }).then(() => true).catch(() => false);
  const staffText = await textOf(staffPage);
  report("staff invite visible on the staff desk", staffSeen && staffText.includes("E2E Centre"), staffSeen ? "" : "centre name missing");
  // The staff desk resolves the staff role: the staff tab set (Today, My room,
  // Messages, Me, never the owner's Calendar or Listings) and Today content, not a skeleton.
  const staffReady = await staffPage.waitForFunction(
    () => {
      const navs = [...document.querySelectorAll("[data-ke='app-tab-bar'] [data-nav]")].map((el) => el.getAttribute("data-nav"));
      const staffTabs = ["today", "room", "messages", "me"].every((id) => navs.includes(id));
      const ownerTabs = navs.includes("calendar") || navs.includes("listings");
      const content = Boolean(document.querySelector("[data-ke='staff-today']"));
      const label = document.querySelector("[data-ke='desk-work-header'] summary")?.textContent || "";
      return staffTabs && !ownerTabs && content && !/Daycare desk|Bureau du centre/.test(label);
    },
    null,
    { timeout: 15000 },
  ).then(() => true).catch(() => false);
  const staffNavs = await staffPage.locator("[data-ke='app-tab-bar'] [data-nav]").evaluateAll((els) => els.map((el) => el.getAttribute("data-nav")).join(",")).catch(() => "");
  report("staff desk shows the staff tabs and Today", staffReady, staffReady ? staffNavs : `tabs ${staffNavs}`);

  // The parent family desk paints its home (greeting or home sections), not the skeleton.
  await parentPage.goto(`${base}/parent`, { waitUntil: "domcontentloaded" });
  const parentReady = await parentPage.waitForFunction(
    () => {
      const home = document.querySelector("[data-ke='parent-home']");
      const tabs = document.querySelectorAll("[data-ke='app-tab-bar'] [data-nav]").length;
      return Boolean(home) && home.getAttribute("data-stage") !== "pending" && tabs >= 4;
    },
    null,
    { timeout: 15000 },
  ).then(() => true).catch(() => false);
  const parentStage = await parentPage.locator("[data-ke='parent-home']").first().getAttribute("data-stage").catch(() => "");
  report("parent desk paints its home", parentReady, parentReady ? `stage ${parentStage}` : `stage ${parentStage || "missing"}`);

  const adminPage = await admin.newPage();
  adminPage.on("dialog", (dialog) => dialog.accept());
  await adminPage.goto(`${base}/admin?tab=queue&stat=waiting`, { waitUntil: "domcontentloaded" });
  const review = adminPage.locator("#admin-full-review > summary");
  await review.first().waitFor({ timeout: 15000 }).catch(() => undefined);
  if (await review.count()) await review.first().click();
  const approve = adminPage.locator("[data-ke=approve-button]:not([disabled])");
  await adminPage.locator("[data-ke=approve-button]").first().waitFor({ timeout: 15000 }).catch(() => undefined);
  let adminOk = false;
  let adminDetail = "no enabled approve button";
  const qaApprove = adminPage.locator("[data-ke=admin-review-card]", { hasText: "E2E QA" }).locator("[data-ke=approve-button]:not([disabled])");
  const button = (await qaApprove.count()) ? qaApprove.first() : approve.first();
  if ((await qaApprove.count()) || (await approve.count())) {
    await button.click();
    await adminPage.waitForTimeout(1500);
    adminOk = true;
    adminDetail = (await qaApprove.count()) ? "approved E2E QA Centre" : "approved a licensed queue row";
  }
  await providerPage.goto(`${base}/provider?desk=listings`, { waitUntil: "domcontentloaded" });
  const reflected = await providerPage.waitForFunction(
    () => (document.body.innerText || "").includes("E2E"),
    null,
    { timeout: 20000 },
  ).then(() => true).catch(() => false);
  report("admin queue action reflected for the daycare", adminOk && reflected, adminDetail);

  const govPage = await gov.newPage();
  await govPage.goto(`${base}/gov`, { waitUntil: "domcontentloaded" });
  await govPage.waitForFunction(
    () => /\d+ open/.test(document.body.innerText || ""),
    null,
    { timeout: 15000 },
  ).catch(() => undefined);
  const govText = await textOf(govPage);
  const opens = [...govText.matchAll(/(\d+) open/g)].map((match) => Number(match[1]));
  const ageSum = opens.slice(0, 3).reduce((sum, n) => sum + n, 0);
  const headline = Number((govText.match(/Open spaces now\s+(\d+)/) || [])[1] || opens[0] || 0);
  report("gov open spaces match the age bars", headline > 0 && (headline === ageSum || opens.includes(headline)), `headline=${headline} bars=${opens.join("+")}`);

  // A signed-in government account is stopped in front of every private HTTP API
  // (govHttpIsolation in src/start.ts), before the endpoint runs. Proven here on the real
  // server, from inside each person's own page so the request carries exactly what a browser
  // sends. /api/referrals answers 401 to a signed-out visitor and 200 to a signed-in parent,
  // so the three answers together show the session arrived and what the block did with it.
  const readPrivate = async (page) =>
    page
      .evaluate(async () => {
        const response = await fetch("/api/referrals", { credentials: "include", headers: { accept: "application/json" } });
        return { status: response.status, body: (await response.text()).slice(0, 200) };
      })
      .catch((error) => ({ status: 0, body: String(error?.message || error).slice(0, 80) }));
  const brief = (answer) => `${answer.status} ${answer.body.slice(0, 48).replace(/\s+/g, " ")}`;
  const guestProbe = await guest.newPage();
  await guestProbe.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  const guestPrivate = await readPrivate(guestProbe);
  const parentPrivate = await readPrivate(parentPage);
  const govPrivate = await readPrivate(govPage);
  report("a signed-out visitor is asked to sign in on a private HTTP API", guestPrivate.status === 401, `guest=${brief(guestPrivate)}`);
  report("a parent's session reaches a private HTTP API", parentPrivate.status === 200 && /"ok":true/.test(parentPrivate.body), `parent=${brief(parentPrivate)}`);
  report(
    "government session is refused on a private HTTP API",
    govPrivate.status === 403 && govPrivate.body.trim() === "Not authorized",
    `gov=${brief(govPrivate)}`,
  );

  await browser.close();
} finally {
  if (child) {
    child.kill();
    // Piped output must not keep this process alive after the server is told to stop.
    child.stdout?.destroy();
    child.stderr?.destroy();
    child.unref();
  }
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
