#!/usr/bin/env node
/**
 * First-run flows, end to end on the loopback e2e fixture, with production
 * flags (nothing turned on beyond the fixture itself).
 *
 * Daycare: claim page → setup checklist with one next step → published
 *          (the admin approval is the seed's `activity` path) → first parent
 *          request on the daycare desk → first reply reaches the parent.
 * Parent:  first visit → search Winnipeg → Save as a guest → sign up →
 *          the saved centre carried over → tour request.
 * Each step checks for one clear next action, a friendly empty state, and
 * EN/FR copy. Never call this against a Vercel host.
 *
 *   node scripts/onboarding-flows-e2e.mjs
 */
import playwright from "playwright";
import { assertLoopback, dismissCookies, dumpPreviewLogs, quietConsent, reporter, shot, seed, startLoopbackPreview, waitForText, waitHydrated } from "./flows-harness.mjs";

const { chromium } = playwright;
const run = Date.now().toString(36);
const parentEmail = `e2e-parent-first-${run}@kidease.test`;
const parentPassword = `Kidease-first-${run}-Run!9`;
const centreSlug = `e2e-new-${run}`.slice(0, 40);

const r = reporter("onboarding-flows-e2e");
const preview = await startLoopbackPreview();
const base = preview.base;
assertLoopback(base);

async function french(page) {
  return (await page.locator("html").getAttribute("lang").catch(() => "")) || "";
}

/** Tap like a person; if something covers the button, log what and fall back to a DOM click. */
async function tap(locator, label) {
  try {
    await locator.first().click({ timeout: 5000 });
  } catch (err) {
    const why = String(err instanceof Error ? err.message : err).split("\n").filter((line) => /intercepts|not visible|disabled|outside/i.test(line)).slice(0, 2).join(" ");
    console.log(`[onboarding] ${label}: real tap failed (${why || "timeout"}); DOM click`);
    await locator.first().evaluate((el) => el.click()).catch(() => undefined);
  }
}

async function signUp(page) {
  const email = page.locator('[data-ke=email-sign-in] input[type="email"]');
  await email.waitFor({ timeout: 25000 });
  await page.waitForFunction(() => {
    const form = document.querySelector('[data-ke="email-sign-in"]');
    return Boolean(form && Object.keys(form).some((key) => key.startsWith("__react")));
  }, null, { timeout: 25000 });
  await waitHydrated(email);
  await email.fill(parentEmail);
  const password = page.locator('[data-ke=email-sign-in] input[type="password"]');
  if (!(await password.isVisible().catch(() => false))) {
    // Email-first look: Continue shows the name and password fields.
    await page.locator("[data-ke=email-primary]").click();
    await password.waitFor({ timeout: 15000 });
  }
  const name = page.locator('[data-ke=email-sign-in] input[autocomplete="name"]');
  if (await name.isVisible().catch(() => false)) await name.fill("Robin First");
  await password.fill(parentPassword);
  const posted = page.waitForResponse((res) => /\/api\/auth\/sign-(up|in)\/email/.test(res.url()) && res.request().method() === "POST", { timeout: 25000 });
  await page.locator("[data-ke=email-primary]").click();
  const res = await posted;
  if (!res.ok()) throw new Error(`sign-up HTTP ${res.status()} ${(await res.text().catch(() => "")).slice(0, 160)}`);
  const deadline = Date.now() + 45000;
  while (Date.now() < deadline) {
    if (!/\/login\/?$/.test(new URL(page.url()).pathname)) return true;
    // Optional Face ID / fingerprint offer after sign up: "Not now" continues.
    // The "account created" confirmation can sit on top of it; close that first.
    const later = page.locator("[data-ke=passkey-offer] button", { hasText: /^(not now|pas maintenant)$/i });
    if (await later.first().isVisible().catch(() => false)) {
      const overlay = page.locator("[data-success-tab-clear]");
      if (await overlay.count()) {
        console.log("[onboarding] sign-up confirmation covers the passkey offer; closing it first");
        await page.keyboard.press("Escape").catch(() => undefined);
        await page.waitForTimeout(500);
        if (await overlay.count()) await overlay.locator("button[aria-label]").first().evaluate((el) => el.click()).catch(() => undefined);
      }
      await tap(later, "passkey Not now");
      await page.waitForTimeout(1500);
    }
    const err = (await page.locator("[data-ke=auth-error]").innerText().catch(() => "")).trim();
    if (err) throw new Error(err);
    await page.waitForTimeout(300);
  }
  return !/\/login\/?$/.test(new URL(page.url()).pathname);
}

async function fillInfoRequest(page, message) {
  const dialog = page.locator("[role=dialog]").last();
  const fill = async (selector, value) => {
    const box = dialog.locator(selector).first();
    if ((await box.count()) && !(await box.inputValue().catch(() => ""))) await box.fill(value);
  };
  await fill('input[autocomplete="given-name"]', "Robin");
  await fill('input[autocomplete="family-name"]', "First");
  await fill('input[autocomplete="tel"], input[type="tel"]', "204-555-0142");
  await fill('input[autocomplete="email"], input[type="email"]', parentEmail);
  const note = dialog.locator("textarea").first();
  if (await note.count()) await note.fill(message);
  await dialog.locator('button[type="submit"]').first().click();
}

const browser = await chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
try {
  /* ================= Parent first visit ================= */
  const parentCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "en-CA" });
  await quietConsent(parentCtx);
  const parent = await parentCtx.newPage();
  parent.setDefaultTimeout(25000);

  await parent.goto(`${base}/`, { waitUntil: "domcontentloaded" });
  await dismissCookies(parent);
  const homeH1 = (await parent.locator("h1").first().innerText().catch(() => "")).trim();
  const searchEntry = await parent.locator('[data-ke*="search"], [role=search], input[type=search], a[href*="/search"]').count();
  r.check("parent: first visit says what KidEase is and offers search", Boolean(homeH1) && searchEntry > 0, homeH1);

  await parent.goto(`${base}/search?q=Winnipeg`, { waitUntil: "domcontentloaded" });
  await dismissCookies(parent);
  await parent.locator('[data-ke=search-result-list] a[href^="/daycare/"], a[href^="/daycare/"]').first().waitFor({ timeout: 30000 }).catch(() => undefined);
  const listingHrefs = await parent
    .locator('a[href^="/daycare/"]')
    .evaluateAll((nodes) => nodes.map((node) => node.getAttribute("href") || "").filter((href) => /^\/daycare\/[^/?#]+$/.test(href) && !href.startsWith("/daycare/city")));
  r.check("parent: /search?q=Winnipeg shows listings", listingHrefs.length > 0, `${listingHrefs.length} links`);

  await parent.goto(`${base}/search?q=zzqxnotaplace`, { waitUntil: "domcontentloaded" });
  await parent.waitForTimeout(1500);
  const emptyText = await parent.locator("body").innerText().catch(() => "");
  const emptyWayOut = await parent.locator('#main-content a[href], #main-content button').count();
  r.check("parent: a search with no results has a friendly way forward", emptyWayOut > 0 && !/^\s*$/.test(emptyText), emptyText.slice(0, 160));

  const listingPath = listingHrefs[0] || "/daycare/e2e-qa-centre";
  await parent.goto(`${base}${listingPath}`, { waitUntil: "domcontentloaded" });
  await dismissCookies(parent);
  const listingName = (await parent.locator("h1").first().innerText().catch(() => "")).trim();
  const save = parent.locator("[data-ke=save-listing]").first();
  await waitHydrated(save);
  await save.click();
  const sheet = parent.locator("[data-ke=save-signin-sheet]");
  const sheetShown = await sheet.waitFor({ timeout: 10000 }).then(() => true).catch(() => false);
  const sheetButtons = sheetShown ? await sheet.locator("button").allInnerTexts() : [];
  r.check("parent: guest Save explains why and offers one next step", sheetShown && sheetButtons.length >= 1, sheetButtons.join(" | "));
  if (sheetShown) await sheet.locator("button").first().click();
  await parent.waitForURL(/\/login/, { timeout: 15000 }).catch(() => undefined);
  const guestList = await parent.evaluate(() => window.localStorage.getItem("kidease-guest-shortlist") || "");
  const loginUrl = new URL(parent.url());
  r.check("parent: Save as a guest opens sign up (intent=up, why=save)", loginUrl.searchParams.get("intent") === "up" && loginUrl.searchParams.get("why") === "save", loginUrl.search);
  r.check("parent: the guest save is remembered before sign up", /"id"/.test(guestList) || guestList.length > 2, guestList.slice(0, 120));

  let signedUp = false;
  try {
    signedUp = await signUp(parent);
  } catch (err) {
    r.check("parent: sign up", false, err instanceof Error ? err.message : String(err));
  }
  if (!signedUp) await shot(parent, "signup");
  r.check("parent: sign up finishes and leaves the login page", signedUp, `${parent.url()} ${(await parent.locator("#main-content").innerText().catch(() => "")).slice(0, 900)}`);

  await parent.goto(`${base}${listingPath}`, { waitUntil: "domcontentloaded" });
  const carried = await parent
    .waitForFunction(() => {
      const button = document.querySelector("[data-ke=save-listing]");
      return Boolean(button && /remove|retirer/i.test(button.getAttribute("aria-label") || ""));
    }, null, { timeout: 25000 })
    .then(() => true)
    .catch(() => false);
  r.check("parent: the centre saved as a guest is saved on the new account", carried);
  await parent.goto(`${base}/parent?tab=saved`, { waitUntil: "domcontentloaded" });
  const savedTab = await waitForText(parent, listingName ? new RegExp(listingName.replace(/[.*+?^${}()|[\]\\]/g, "\\$&").slice(0, 40)) : /Saved/, 25000);
  r.check("parent: Saved tab lists the carried-over centre", savedTab.ok, listingName);

  /* ================= Daycare claim and setup ================= */
  const guestCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-CA" });
  await quietConsent(guestCtx);
  const guest = await guestCtx.newPage();
  guest.setDefaultTimeout(25000);
  await guest.goto(`${base}/claim`, { waitUntil: "domcontentloaded" });
  await dismissCookies(guest);
  const claimPage = await guest.locator("[data-ke=claim-page]").waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
  await waitHydrated(guest.locator("[data-ke=claim-find]"));
  await guest.locator("[data-ke=claim-find]").fill("Winnipeg").catch(() => undefined);
  const claimHits = await guest
    .waitForFunction(() => {
      const list = document.querySelector("[data-ke=claim-find]")?.parentElement?.querySelector("ul");
      return Boolean(list && !list.getAttribute("aria-busy")?.includes("true") && (list.querySelectorAll("button").length > 0 || /no|aucun/i.test(list.textContent || "")));
    }, null, { timeout: 20000 })
    .then(() => true)
    .catch(() => false);
  const listOwn = await guest.locator('main a[href*="list-new"]').count();
  const claimList = await guest.locator("[data-ke=claim-find] ~ ul, [data-ke=claim-find] + ul").first().innerText().catch(() => "");
  r.check("daycare: claim page finds centres and always offers List your centre", claimPage && claimHits && listOwn > 0, `hits=${claimHits} listOwn=${listOwn} ${claimList.slice(0, 160)}`);
  await guest.goto(`${base}/fr/claim`, { waitUntil: "domcontentloaded" });
  const frClaim = await guest.locator("main").innerText().catch(() => "");
  r.check("daycare: /fr/claim is French", (await french(guest)).startsWith("fr") && /centre|garderie|Trouvez/i.test(frClaim) && !/Find your centre/.test(frClaim), frClaim.slice(0, 120));

  const providerCtx = await browser.newContext({ viewport: { width: 1280, height: 800 }, locale: "en-CA" });
  await seed(providerCtx, base, { role: "provider", fresh: run, ownSlug: centreSlug });
  await quietConsent(providerCtx);
  const provider = await providerCtx.newPage();
  provider.setDefaultTimeout(25000);
  await provider.goto(`${base}/provider?desk=listings`, { waitUntil: "domcontentloaded" });
  await dismissCookies(provider);
  const progress = await provider.locator("[data-ke=claim-progress]").first().waitFor({ timeout: 30000 }).then(() => true).catch(() => false);
  const nextStep = provider.locator("[data-ke=claim-progress-next]");
  const nextCount = await nextStep.count();
  r.check("daycare: setup checklist shows exactly one next step", progress && nextCount === 1, `next=${nextCount}`);
  const nextHref = nextCount ? await nextStep.first().getAttribute("href") : "";
  r.check("daycare: the next step points at the form to fill", /^#listing-health-/.test(nextHref || ""), nextHref || "");

  await seed(providerCtx, base, { role: "provider", fresh: run, ownSlug: centreSlug, activity: true });
  const liveRes = await guest.goto(`${base}/daycare/${centreSlug}`, { waitUntil: "domcontentloaded" });
  const liveText = await guest.locator("main").innerText().catch(() => "");
  r.check("daycare: published listing is public", (liveRes?.status() || 0) < 400 && /E2E Centre/.test(liveText), `status=${liveRes?.status()}`);

  /* ================= First parent request and first reply ================= */
  await parent.goto(`${base}/daycare/${centreSlug}`, { waitUntil: "domcontentloaded" });
  const cta = parent.locator("[data-ke=listing-sticky-cta]").first();
  await waitHydrated(cta).catch(() => undefined);
  const ctaLabel = (await cta.innerText().catch(() => "")).trim();
  await cta.click().catch(() => undefined);
  // The main button now sits at the very bottom right. Park the pointer so it is not left hovering
  // a button of the sheet that opens over the same spot (a hovered button lifts by 1px, which
  // reads as "not stable" to the next click).
  await parent.mouse.move(2, 2).catch(() => undefined);
  const requestNote = `First visit question ${run}`;
  // Claimed, no tour times yet: the tour sheet offers Request info.
  const dialog = parent.locator("[role=dialog]").last();
  await dialog.waitFor({ timeout: 15000 }).catch(() => undefined);
  const askInfo = dialog.getByRole("button", { name: /request info|demander des renseignements/i });
  // The tour sheet loads its times first; claimed with no times offers Request info.
  await parent
    .waitForFunction(() => {
      const box = [...document.querySelectorAll("[role=dialog]")].pop();
      return Boolean(box && (/request info|demander des renseignements/i.test(box.textContent || "") || box.querySelector('button[type="submit"]')));
    }, null, { timeout: 20000 })
    .catch(() => undefined);
  if (await askInfo.count()) await askInfo.first().click();
  await fillInfoRequest(parent, requestNote).catch(async (err) => {
    await shot(parent, "first-request");
    r.check("parent: request form", false, `cta=${ctaLabel} dialogs=${await parent.locator("[role=dialog]").count()} ${(await parent.locator("[role=dialog]").last().innerText().catch(() => "")).slice(0, 500)} :: ${String(err).slice(0, 80)}`);
  });
  const sent = await parent.locator("[data-ke=request-info-success]").waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
  r.check("parent: first request sends and says what happens next", sent);

  await provider.goto(`${base}/provider?desk=requests`, { waitUntil: "domcontentloaded" });
  const seen = await waitForText(provider, /Robin/, 25000);
  r.check("daycare: first parent request shows on the daycare desk", seen.ok, seen.text.slice(0, 200));

  await provider.goto(`${base}/inbox?view=centre`, { waitUntil: "domcontentloaded" });
  const thread = provider.locator('a[href^="/inbox/"]', { hasText: /Robin/ }).first();
  await thread.waitFor({ timeout: 25000 }).catch(() => undefined);
  if (await thread.count()) await thread.click();
  const reply = `Thanks Robin, come by Tuesday ${run}`;
  const composer = provider.locator("[data-ke=thread-composer] input").first();
  const composerShown = await composer.waitFor({ timeout: 25000 }).then(() => true).catch(() => false);
  if (composerShown) {
    await composer.fill(reply);
    await provider.locator('[data-ke=thread-composer] button[type="submit"]').click();
  }
  const replied = await waitForText(provider, new RegExp(`Tuesday ${run}`), 20000);
  r.check("daycare: first reply sends from the thread", composerShown && replied.ok);

  await parent.goto(`${base}/inbox`, { waitUntil: "domcontentloaded" });
  const parentThread = parent.locator('a[href^="/inbox/"]').first();
  await parentThread.waitFor({ timeout: 25000 }).catch(() => undefined);
  if (await parentThread.count()) await parentThread.click();
  const gotReply = await waitForText(parent, new RegExp(`Tuesday ${run}`), 25000);
  r.check("parent: the first reply reaches the parent", gotReply.ok, gotReply.text.slice(0, 160));

  /* ================= Tour request on the saved centre ================= */
  await parent.goto(`${base}${listingPath}`, { waitUntil: "domcontentloaded" });
  const sticky = parent.locator("[data-ke=listing-sticky-tour]");
  const primary = parent.locator("[data-ke=listing-sticky-cta]");
  await sticky.or(primary).first().waitFor({ timeout: 25000 }).catch(() => undefined);
  const stickyLabel = (await sticky.first().innerText().catch(() => "")).trim();
  const tourCta = /tour|visit|visite/i.test(stickyLabel) ? sticky.first() : primary.first();
  const tourLabel = (await tourCta.innerText().catch(() => "")).trim();
  await waitHydrated(tourCta);
  await tourCta.click().catch(() => undefined);
  await parent.mouse.move(2, 2).catch(() => undefined);
  const tourDialog = parent.locator("[role=dialog]").last();
  await tourDialog.waitFor({ timeout: 15000 }).catch(() => undefined);
  await parent
    .waitForFunction(() => {
      const box = [...document.querySelectorAll("[role=dialog]")].pop();
      return Boolean(box && (box.querySelector("textarea") || box.querySelector("fieldset button") || /request info|demander/i.test(box.textContent || "")));
    }, null, { timeout: 20000 })
    .catch(() => undefined);
  const slot = tourDialog.locator("fieldset button").filter({ hasNotText: /all dates|toutes les dates/i });
  const slotCount = await slot.count();
  if (slotCount) await slot.last().click();
  const textareas = tourDialog.locator("textarea");
  if (await textareas.count()) await textareas.first().fill("Weekday mornings");
  const info = tourDialog.getByRole("button", { name: /request info|demander des renseignements/i });
  if (!slotCount && !(await textareas.count()) && (await info.count())) {
    await info.first().click();
    await fillInfoRequest(parent, "Can we visit?");
  } else {
    await tap(tourDialog.locator('button[type="submit"]'), "Book a tour");
  }
  const tourSent = await parent
    .locator("[data-ke=request-info-success], [data-ke=request-tour-success], [data-ke=tour-request-success], [role=dialog]:has-text('sent'), [role=dialog]:has-text('envoy')")
    .first()
    .waitFor({ timeout: 25000 })
    .then(() => true)
    .catch(() => false);
  if (!tourSent) await shot(parent, "tour-request");
  const toasts = await parent.locator("[data-sonner-toast]").allInnerTexts().catch(() => []);
  r.check("parent: tour request (or the info request it falls back to) sends", tourSent, `toasts=${toasts.join(" | ")} slots=${slotCount} ${tourLabel} ${(await parent.locator("[role=dialog]").last().innerText().catch(() => "")).slice(-400)}`);

  /* ================= French first visit ================= */
  const frCtx = await browser.newContext({ viewport: { width: 390, height: 844 }, locale: "fr-CA" });
  await quietConsent(frCtx);
  const fr = await frCtx.newPage();
  const frErrors = [];
  fr.on("pageerror", (err) => frErrors.push(String(err.message || err).slice(0, 160)));
  fr.on("console", (msg) => {
    if (msg.type() === "error") frErrors.push(msg.text().slice(0, 160));
  });
  await fr.goto(`${base}/fr/search?q=Winnipeg`, { waitUntil: "domcontentloaded" });
  await dismissCookies(fr);
  const frSearch = await fr.locator("body").innerText().catch(() => "");
  const frLang = await french(fr);
  r.check("FR: /fr/search?q=Winnipeg is French", frLang.startsWith("fr") && /garderie|Garderies|résultat|places|Rechercher|Explorer/i.test(frSearch), `${frLang} ${frSearch.slice(0, 200)}`);
  await fr.goto(`${base}/fr${listingPath}`, { waitUntil: "domcontentloaded" });
  const frSave = fr.locator("[data-ke=save-listing]").first();
  if (await frSave.count()) {
    await waitHydrated(frSave);
    await tap(frSave, "FR Save");
  }
  let frSheetShown = await fr.locator("[data-ke=save-signin-sheet]").waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  if (!frSheetShown && (await frSave.count())) {
    console.log("[onboarding] FR Save: no sheet after the first tap; tapping again");
    await tap(frSave, "FR Save (again)");
    frSheetShown = await fr.locator("[data-ke=save-signin-sheet]").waitFor({ timeout: 6000 }).then(() => true).catch(() => false);
  }
  const frSheet = await fr.locator("[data-ke=save-signin-sheet]").innerText().catch(() => "");
  const frSaves = await fr.locator("[data-ke=save-listing]").count();
  r.check("FR: guest Save sheet is French", /Connexion|connecter|Enregistr|compte/i.test(frSheet) && !/\bSign in\b/.test(frSheet), `saves=${frSaves} hydrated=${await frSave.evaluate((el) => Object.keys(el).some((k) => k.startsWith("__react"))).catch(() => "?")} errors=${frErrors.slice(0, 4).join(" | ")} ${fr.url()} ${frSheet.slice(0, 200)}`);
} catch (err) {
  r.check("onboarding e2e ran to the end", false, err instanceof Error ? err.stack || err.message : String(err));
} finally {
  await browser.close().catch(() => undefined);
  dumpPreviewLogs(preview, r.results.some((row) => !row.ok));
  await preview.stop();
}
r.finish();
