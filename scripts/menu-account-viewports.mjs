import assert from "node:assert/strict";
import { mkdirSync } from "node:fs";
import { join } from "node:path";
import { chromium } from "playwright";

const origin = new URL(process.argv[2] ?? "http://127.0.0.1:8081");
assert.equal(origin.hostname, "127.0.0.1", "Use a loopback server with E2E_ROLE_FIXTURE=1");
const output = process.argv[3];
if (output) mkdirSync(output, { recursive: true });

const visitorGroups = {
  "Find care": ["Search", "Claim your daycare"],
  Settings: ["Language English", "Appearance Light", "Accessibility"],
  Help: ["Get help", "Guides", "Legal", "About KidEase"],
};
const parentGroups = {
  "Find care": ["Search", "Saved", "Children"],
  "Your care": ["Requests and tours", "Waitlists", "Daily care", "Pay", "Tour calendar", "From your daycare", "Search alerts"],
  "My family": ["Share family", "Documents", "Learning stories"],
  Account: ["Account settings", "Notifications"],
  Settings: visitorGroups.Settings,
  Help: visitorGroups.Help,
};
const daycareGroups = {
  "Your centre": ["Listings", "Hours and open spots", "Licence", "Documents"],
  Families: ["Requests", "Tours", "Calendar"],
  Team: ["Employees", "Screening"],
  Money: ["Earnings"],
  Account: parentGroups.Account,
  Settings: visitorGroups.Settings,
  Help: visitorGroups.Help,
};
const accountRows = [
  "Personal information", "Login & security", "Privacy", "Notifications",
  "Payments", "Languages & translation", "Accessibility", "Appearance",
];

function plain(text) {
  return text.replace(/\s+/g, " ").trim();
}

async function visit(page, path) {
  const response = await page.goto(new URL(path, origin).href, { waitUntil: "domcontentloaded" });
  assert.ok(response?.ok(), `${path} responded ${response?.status()}`);
}

async function capture(page, name, width) {
  if (!output || (width !== 390 && width !== 1280)) return;
  await page.evaluate(() => document.fonts.ready);
  const viewport = page.viewportSize();
  const height = await page.evaluate(() => document.documentElement.scrollHeight);
  await page.setViewportSize({ width, height: Math.max(height, viewport.height) });
  await page.screenshot({ path: join(output, `${name}-${width}.png`), animations: "disabled" });
  await page.setViewportSize(viewport);
}

async function verifyColumn(page, column, width, maxWidth) {
  const box = await column.boundingBox();
  assert.ok(box && box.width <= Math.min(width, maxWidth), `column width at ${width}px`);
  assert.ok(Math.abs(box.x - (width - box.width - box.x)) <= 2, `column centred at ${width}px`);
  assert.equal(await page.locator("header.ke-site-header").isVisible(), true);
  if (width === 390) assert.equal(await page.locator('[data-ke="app-tab-bar"]').isVisible(), true);
}

async function verifyMenu(page, role, expected) {
  await visit(page, "/menu");
  const menu = page.locator('[data-ke="phone-menu-groups"]');
  await menu.waitFor();
  for (const width of [390, 820, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    for (const [group, labels] of Object.entries(expected)) {
      const links = menu.getByRole("navigation", { name: group, exact: true }).getByRole("link");
      await links.last().waitFor();
      assert.deepEqual((await links.allInnerTexts()).map(plain), labels, `${role} ${group} at ${width}px`);
    }
    assert.deepEqual(await menu.locator(":scope > nav:not([data-ke]) > h2").allTextContents(), Object.keys(expected));
    assert.equal(await menu.locator('[data-ke="menu-sign-in"]').count(), role === "visitor" ? 1 : 0);
    assert.equal(await menu.getByRole("button", { name: "Sign out", exact: true }).count(), role === "visitor" ? 0 : 1);
    assert.doesNotMatch(await menu.innerText(), /\b(Upgrade|My plan|Blocked list)\b/i);
    await verifyColumn(page, menu, width, 640);
    await capture(page, `menu-${role}`, width);
  }
}

async function verifyAccount(page, host) {
  await visit(page, "/menu?screen=account");
  const account = page.locator('[data-ke="airbnb-account"]');
  const title = account.getByRole("heading", { name: "Account settings", exact: true });
  const rows = account.getByRole("navigation", { name: "Account settings", exact: true }).getByRole("link");
  await title.waitFor();
  for (const width of [390, 820, 1280, 1440]) {
    await page.setViewportSize({ width, height: 844 });
    assert.deepEqual(await rows.allInnerTexts(), accountRows.map((label) => host && label === "Payments" ? "Payments & payouts" : label));
    assert.equal(await rows.first().evaluate((row) => row.getBoundingClientRect().height), 64);
    assert.equal(await rows.first().locator("svg").first().evaluate((icon) => getComputedStyle(icon).strokeWidth), "1.75px");
    assert.equal(await title.evaluate((heading) => getComputedStyle(heading).fontSize), "32px");
    const role = account.getByRole("navigation", { name: host ? "Your centre" : "Your family" });
    assert.deepEqual(await role.getByRole("link").allInnerTexts(), host ? ["Centre profile", "Staff", "Licence & documents"] : ["Children", "Co-parent"]);
    assert.equal(await account.getByText("Version 1.0.2 (6)", { exact: true }).isVisible(), true);
    await verifyColumn(page, account, width, width >= 1024 ? 600 : 640);
    await capture(page, `account-${host ? "daycare" : "parent"}`, width);
  }
  await page.setViewportSize({ width: 360, height: 844 });
  assert.equal(await title.evaluate((heading) => getComputedStyle(heading).fontSize), "28px");
  await page.evaluate(() => { document.documentElement.dataset.ui = "airbnb-v1"; });
  await verifyColumn(page, account, 360, 640);
  await page.evaluate(() => { delete document.documentElement.dataset.ui; });
  if (host) {
    await rows.filter({ hasText: "Payments & payouts" }).click();
    const payouts = page.getByRole("link", { name: "Payouts", exact: true });
    await payouts.waitFor();
    assert.match(await payouts.getAttribute("href"), /screen=earnings&view=payouts/);
  } else {
    assert.match(await rows.filter({ hasText: /^Payments$/ }).getAttribute("href"), /\/account\?section=wallet/);
    await rows.filter({ hasText: /^Privacy$/ }).click();
    await page.getByRole("heading", { name: "Privacy", exact: true }).waitFor();
    assert.match(await page.getByRole("link", { name: /blocked/i }).last().getAttribute("href"), /screen=blocked/);
    await page.getByRole("heading", { name: "Delete account", exact: true }).waitFor();
  }
  await visit(page, "/fr/menu?screen=account");
  const fr = page.locator('[data-ke="airbnb-account"]');
  await fr.getByRole("heading", { name: "Réglages du compte" }).waitFor();
  const labels = (await fr.getByRole("link").allInnerTexts()).map(plain);
  for (const label of [
    "Renseignements personnels", "Connexion et sécurité", "Confidentialité", "Notifications",
    "Langues et traduction", "Accessibilité", "Apparence",
    ...(host ? ["Paiements et versements", "Profil du centre", "Personnel", "Permis et documents"] : ["Paiements", "Enfants", "Coparent"]),
  ]) assert.ok(labels.includes(label), label);
}

const browser = await chromium.launch({ args: ["--disable-dev-shm-usage"] });
try {
  for (const [role, groups] of [["visitor", visitorGroups], ["parent", parentGroups], ["provider", daycareGroups]]) {
    const context = await browser.newContext({ locale: "en-CA", reducedMotion: "reduce", viewport: { width: 390, height: 844 } });
    try {
      if (role !== "visitor") {
        const response = await context.request.post(new URL("/api/e2e-seed", origin).href, {
          data: { role, paid: true },
          headers: { origin: origin.origin },
        });
        assert.ok(response.ok(), `seed ${role} responded ${response.status()}`);
      }
      const page = await context.newPage();
      await verifyMenu(page, role, groups);
      if (role === "visitor") {
        const touchPage = await browser.newPage({ hasTouch: true, reducedMotion: "reduce" });
        try {
          for (const width of [768, 1366]) {
            await touchPage.setViewportSize({ width, height: 1024 });
            await visit(touchPage, "/menu?app=1");
            const layout = await touchPage.locator('[data-nav="phone-about"]').evaluate(async (row) => {
              document.documentElement.style.setProperty("--ke-safe-bottom", "34px");
              await document.fonts.ready;
              const frame = () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
              await frame();
              window.scrollTo({ top: document.scrollingElement.scrollHeight, behavior: "instant" });
              await frame();
              const bar = document.querySelector('[data-ke="app-tab-bar"]');
              const shown = bar?.getClientRects().length > 0;
              const content = row.closest('[data-ke="menu-content"]');
              const edge = shown
                ? bar.firstElementChild.getBoundingClientRect().top
                : content.getBoundingClientRect().bottom + parseFloat(getComputedStyle(content.parentElement).paddingBottom);
              const max = shown ? 25 + innerHeight - edge : 59;
              return { shown, gap: edge - row.getBoundingClientRect().bottom, max };
            });
            assert.equal(layout.shown, width < 1024, `guest Menu floating tabs at ${width}px`);
            assert.ok(layout.gap >= -1 && layout.gap <= layout.max, `guest Menu bottom gap at ${width}px: ${layout.gap}px`);
          }
        } finally {
          await touchPage.close();
        }
        await page.locator('[data-nav="phone-language"]').click();
        await page.locator('[data-ke="airbnb-locale-fr"]').click();
        await page.waitForURL((url) => url.pathname === "/fr/menu" && url.searchParams.get("screen") === "language");
        await visit(page, "/fr/menu");
        await page.getByRole("navigation", { name: "Paramètres" }).getByText("Français", { exact: true }).waitFor();
        await visit(page, "/menu?screen=account");
        await page.getByRole("heading", { name: /Sign in to see this|Connectez-vous pour voir ceci/ }).waitFor();
      } else {
        await verifyAccount(page, role === "provider");
        await visit(page, "/menu");
        await page.locator('[data-ke="menu-sign-out"]').click();
        await page.waitForURL((url) => /^\/(fr\/)?login$/.test(url.pathname));
      }
      console.log(`Menu and account passed for ${role}`);
    } finally {
      await context.close();
    }
  }
} finally {
  await browser.close();
}
