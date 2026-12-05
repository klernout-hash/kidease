import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";
import test from "node:test";
import { chromium, expect } from "playwright/test";
import { productionServerFnId } from "./server-fn-ids.mjs";

const target = process.env.DRAFT_D_URL;
const options = { skip: !target && "Set DRAFT_D_URL to the local app", timeout: 120_000 };
const featuredId = productionServerFnId("src/lib/server/daycares.ts", "featuredDaycares");
const cards = Array.from({ length: 28 }, (_, index) => ({
  id: `draft-d-centre-${index}`,
  slug: `draft-d-centre-${index}`,
  name: `Draft D Centre ${index + 1}`,
  city: "Winnipeg",
  province: "MB",
  distanceKm: index + 1,
  lat: 49.9 + index / 1000,
  lng: -97.15,
  ageMinMonths: 0,
  ageMaxMonths: 60,
  agesKnown: true,
  amenities: "",
  photos: [],
  spotsTotal: 0,
  fromPrice: 0,
  live: false,
  facilityType: "child_care_centre",
  ...(index === 0 ? { live: true, spotsTotal: 1, lastVacancyUpdatedAt: new Date().toISOString() } : {}),
  ...(index >= 18 ? { feeProgram: "mb-10-day", feeConfirmed: true } : {}),
}));

async function visit(viewport, run, { touch = false, parent = false, path = "/" } = {}) {
  const base = new URL(target);
  assert.ok(["127.0.0.1", "localhost", "[::1]"].includes(base.hostname), "Loopback only");
  const browser = await chromium.launch();
  try {
    const context = await browser.newContext({
      viewport,
      hasTouch: touch,
      reducedMotion: "reduce",
      timezoneId: "America/Winnipeg",
    });
    await context.route("**/*", async (route) => {
      const url = new URL(route.request().url());
      if (url.origin !== base.origin) return route.abort();
      if (!url.pathname.startsWith("/_serverFn/")) return route.continue();
      const id = url.pathname.split("/").at(-1);
      const devId = Buffer.from(id, "base64url").toString();
      if (id !== featuredId && !devId.includes("featuredDaycares_")) return route.continue();
      return route.fulfill({ json: { result: cards } });
    });
    await context.addInitScript((recent) => {
      localStorage.setItem("kidease-resume-path", `/daycare/${recent.slug}`);
      localStorage.setItem("kidease-recent", JSON.stringify([recent]));
    }, cards[0]);
    if (parent) {
      const seed = await context.request.post(new URL("/api/e2e-seed", base).href, {
        data: { role: "parent" },
        headers: { origin: base.origin },
      });
      assert.equal(seed.status(), 200, "Enable the loopback parent fixture");
    }
    const page = await context.newPage();
    await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded", timeout: 90_000 });
    await run(page);
    const out = process.env.DRAFT_D_SCREENSHOTS;
    if (out && path === "/") {
      await expect(page.locator(`${marker("home-rows")} [data-slug="draft-d-centre-0"]`)).toBeVisible();
      await mkdir(out, { recursive: true });
      const consent = page.getByRole("button", { name: "Essential only" });
      if (await consent.isVisible()) await consent.click();
      await page.evaluate(() => {
        document.activeElement?.blur();
        window.scrollTo(0, 0);
      });
      await page.screenshot({ path: join(out, `${parent ? "parent" : "visitor"}-${viewport.width}x${viewport.height}.png`) });
    }
  } finally {
    await browser.close();
  }
}

const marker = (name) => `[data-ke="${name}"]`;

test("Draft D at 1512×900 shows seven square photos, a centred category strip, and a claim banner after row two", options, async () => {
  await visit({ width: 1512, height: 900 }, async (page) => {
    const location = page.locator(marker("home-laptop-location"));
    const categories = page.locator(marker("home-laptop-categories"));
    const rows = page.locator(`${marker("home-rows")} > .ke-listing-rail`);
    const claim = page.locator(`${marker("home-laptop-claim")}:visible`);
    const first = rows.first();
    const lead = first.locator('[data-slug="draft-d-centre-0"]');
    await expect(lead).toBeVisible({ timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
    await expect(location).toHaveText(/Showing Winnipeg\s*·\s*Use my location\s*·\s*Change\s*·\s*✦ Match me with AI/);
    await expect(page.locator(marker("home-continue"))).toBeHidden();
    await expect(page.locator(marker("place-prompt"))).toBeHidden();
    await expect(page.locator(`${marker("srch3")} .srch3-label`)).toHaveText(["Where", "Child's age", "Start date"]);
    await expect(page.locator(marker("msv2-pill"))).toBeHidden();
    await expect(categories.locator("a")).toHaveCount(8);
    await expect(categories.locator("button")).toHaveCount(0);
    const current = categories.locator('[aria-current="page"]');
    await expect(current).toHaveCSS("text-decoration-line", "underline");
    assert.ok((await current.locator("img").boundingBox()).y < (await current.getByText("All").boundingBox()).y);
    await expect(first.getByText("Closest to you", { exact: true }).filter({ visible: true })).toBeVisible();
    await expect(lead.locator(marker("card-spot-badge"))).toHaveText("1 spot");
    await expect(lead.locator(marker("card-spot-badge"))).toBeVisible();
    await expect(lead.locator(marker("home-laptop-fee-ages"))).not.toContainText("CA$");
    await expect(rows.nth(1).getByRole("heading", { level: 2 })).toContainText("10 a day near you", { ignoreCase: true });
    await expect(claim).toHaveCount(1);
    assert.equal(await claim.getAttribute("href"), "/claim");
    assert.ok((await claim.boundingBox()).height <= 48);
    assert.ok(await rows.nth(1).evaluate((row) => row.nextElementSibling?.matches('[data-ke="home-laptop-claim"]')));
    const visiblePhotos = await first.locator(".ke-card-photo").evaluateAll((photos) => {
      const port = photos[0].closest(".ke-rail").getBoundingClientRect();
      return photos.map((photo) => photo.getBoundingClientRect()).filter((rect) => rect.right <= port.right + 1)
        .map(({ y, width, height }) => ({ y, width, height }));
    });
    assert.equal(visiblePhotos.length, 7);
    assert.ok(visiblePhotos.every(({ y, width, height }) => y + height < 900 && Math.abs(width - height) <= 1));
    await expect(first.locator(".ke-listing-rail-arrow:visible")).toHaveCount(2);
    const recent = page.locator(marker("home-laptop-recent"));
    await expect(recent.locator('[data-slug="draft-d-centre-0"]')).toBeVisible();
    assert.equal(await rows.locator('[data-slug="draft-d-centre-0"]').count(), 1);

    await location.getByRole("button", { name: "Change" }).click();
    await expect(page.locator(marker("msv2-sheet"))).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(marker("msv2-sheet"))).toBeHidden();
    await location.getByRole("button", { name: "Match me with AI" }).click();
    await expect(page.locator(marker("smart-match-chat"))).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.locator(marker("smart-match-chat"))).toBeHidden();
    await page.context().setGeolocation({ latitude: 49.895, longitude: -97.138 });
    await page.context().grantPermissions(["geolocation"]);
    await location.getByRole("button", { name: "Use my location" }).click();
    await expect.poll(() => page.evaluate(() => JSON.parse(localStorage.getItem("kidease-origin"))?.source)).toBe("gps");
  });
});

test("Draft D at 1280px starts with a right category arrow and reveals the left arrow on scroll", options, async () => {
  await visit({ width: 1280, height: 800 }, async (page) => {
    const categories = page.locator(marker("home-laptop-categories"));
    const next = categories.getByRole("button", { name: "Next listings" });
    const previous = categories.getByRole("button", { name: "Previous listings" });
    await expect(next).toBeVisible();
    await expect(previous).toBeHidden();
    await next.click();
    await expect(previous).toBeVisible();
    await previous.click();
    await expect(previous).toBeHidden();
    await expect(page.locator(`${marker("home-rows")} .ke-card-photo`).first()).toBeVisible();
  });
});

test("French home at the 1024px touch breakpoint uses the same three-field search and translated actions", options, async () => {
  await visit({ width: 1024, height: 768 }, async (page) => {
    await expect(page.locator(marker("srch3"))).toBeVisible();
    await expect(page.locator(`${marker("srch3")} .srch3-label`)).toHaveText(["Où", "Âge de l'enfant", "Date de début"]);
    await expect(page.locator(marker("msv2-pill"))).toBeHidden();
    await expect(page.locator(marker("home-laptop-location"))).toContainText("Trouver ma garderie avec l’IA");
    await expect(page.locator(marker("home-laptop-claim"))).toHaveAttribute("href", "/fr/claim");
  }, { touch: true, path: "/fr" });
});

for (const width of [390, 834]) {
  test(`Home at ${width}px keeps its single search pill, Continue card, and location prompt`, options, async () => {
    await visit({ width, height: 900 }, async (page) => {
      await expect(page.locator(marker("msv2-pill"))).toBeVisible();
      await expect(page.locator(marker("srch3"))).toBeHidden();
      await expect(page.locator(marker("home-continue"))).toBeVisible();
      await expect(page.locator(marker("place-prompt"))).toBeVisible();
      await expect(page.locator(marker("home-laptop-location"))).toBeHidden();
      await expect(page.locator(marker("home-laptop-categories"))).toBeHidden();
      await expect(page.locator(marker("home-laptop-claim"))).toBeHidden();
    }, { touch: true });
  });
}

if (process.env.DRAFT_D_SCREENSHOTS) {
  for (const [width, height] of [[1512, 900], [1280, 800]]) {
    test(`Signed-in parent opens Draft D at ${width}×${height}`, options, async () => {
      await visit({ width, height }, async (page) => {
        await expect(page.locator('header [data-menu="account-pill"]')).toBeVisible();
        await expect(page.locator(marker("home-laptop-location"))).toBeVisible();
        await expect(page.locator(`${marker("home-rows")} [data-slug="draft-d-centre-0"]`)).toBeVisible();
      }, { parent: true });
    });
  }
}
