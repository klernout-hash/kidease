import assert from "node:assert/strict";
import { mkdir } from "node:fs/promises";
import { join } from "node:path";

const listingPath = "/daycare/chapman-day-care-inc-3057";
const cases = [listingPath, "/about", "/help", "/claim", "/menu?section=legal", "/fr/aide"];
const control = "[data-back-via]:visible";

export async function runBackButtonViewports(browser, base, screenshotDir) {
  const problems = [];
  const check = async (page, path, width, appChrome = width < 1024) => {
    await page.goto(new URL(path, base).href, { waitUntil: "domcontentloaded", timeout: 30000 });
    // The listing swaps its SSR preview for the loaded page after hydration.
    // Read the rendered controls together, so the swap cannot split the count
    // and geometry checks across two different page renders.
    const snapshot = await page.waitForFunction(() => {
      const visible = [...document.querySelectorAll("[data-back-via]")].filter((node) =>
        node.getClientRects().length && getComputedStyle(node).visibility === "visible");
      if (!visible.some((node) => node.hasAttribute("data-back-ready"))) return false;
      return visible.map((node) => {
        const { height, width, y } = node.getBoundingClientRect();
        return {
          height, width, y,
          text: node.innerText.trim(),
          accessibleName: node.getAttribute("aria-label"),
          marker: node.getAttribute("data-ke"),
          inHeader: Boolean(node.closest(".ke-site-header")),
        };
      });
    }, null, { timeout: 12000 });
    const backs = await snapshot.jsonValue();
    assert.equal(backs.length, 1, "expected one visible route back");
    const back = backs[0];
    assert.ok(back.height >= 44 && back.width >= 44 && back.y < 200, JSON.stringify(back));
    assert.ok(back.text, "visible text label");
    assert.ok(back.accessibleName, "accessible name");
    if (path === listingPath) assert.equal(back.marker, appChrome ? "listing-back" : "listing-backlink");
    else assert.equal(back.inHeader, appChrome, "header slot on app widths, content slot on desktop");
  };
  if (screenshotDir) await mkdir(screenshotDir, { recursive: true });

  // Each worker uses one context and page to avoid launching a browser per route.
  await Promise.all([390, 820, 960, 1440].map(async (width) => {
    const page = await browser.newPage({
      viewport: { width, height: width === 820 ? 1180 : 900 },
      hasTouch: width <= 820,
      locale: "en-CA",
      reducedMotion: "reduce",
    });
    try {
      for (const path of cases) {
        try {
          await check(page, path, width);
        } catch (error) {
          problems.push(`${width}px ${path}: ${error.message}`);
        }
      }
      await page.goto(new URL("/menu", base).href, { waitUntil: "domcontentloaded" });
      assert.equal(await page.locator(control).count(), 0, "Menu root");
    } catch (error) {
      problems.push(`${width}px: ${error.message}`);
    } finally {
      await page.close();
    }
  }));

  if (screenshotDir) {
    for (const [width, path, file] of [[390, "/help", "back-help-390.png"], [1280, "/about", "back-about-1280.png"]]) {
      const page = await browser.newPage({ viewport: { width, height: 900 } });
      try {
        await check(page, path, width);
        await page.screenshot({ path: join(screenshotDir, file) });
      } catch (error) {
        problems.push(`Screenshot ${width}px ${path}: ${error.message}`);
      } finally {
        await page.close();
      }
    }
  }

  const page = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await check(page, listingPath, 1440);
    const back = page.locator(control);
    const target = new URL(await back.getAttribute("href"), base);
    assert.equal(target.pathname, "/search");
    assert.equal(target.searchParams.get("q"), "Winnipeg, MB");
    assert.equal(await back.getAttribute("data-back-via"), "fallback");
    const lengthBefore = await page.evaluate(() => history.length);
    await back.click();
    await page.waitForURL((url) => url.pathname === "/search", { timeout: 10000, waitUntil: "domcontentloaded" });
    assert.equal(await page.evaluate(() => history.length), lengthBefore, "cold back replaces the listing entry");
  } catch (error) {
    problems.push(`Cold listing: ${error.message}`);
  } finally {
    await page.close();
  }

  for (const [name, path, opts] of [
    ["Windows", "/help?store=microsoft", {}],
    ["Native app chrome", "/help", { hasTouch: true, userAgent: "Mozilla/5.0 (iPad) AppleWebKit/605.1.15 KidEaseNative" }],
  ]) {
    const page = await browser.newPage({ viewport: { width: 1280, height: 900 }, ...opts });
    try {
      await check(page, path, 1280, name !== "Windows");
    } catch (error) {
      problems.push(`${name}: ${error.message}`);
    } finally {
      await page.close();
    }
  }

  const historyPage = await browser.newPage({ viewport: { width: 1440, height: 900 } });
  try {
    await check(historyPage, "/about", 1440);
    await historyPage.locator('[data-ke="list-your-daycare"]:visible').first().click();
    await historyPage.waitForURL((url) => url.pathname === "/claim", { timeout: 10000, waitUntil: "domcontentloaded" });
    const back = historyPage.locator(control);
    await back.and(historyPage.locator('[data-back-via="history"]')).waitFor({ timeout: 5000 });
    await back.click();
    await historyPage.waitForURL((url) => url.pathname === "/about", { timeout: 10000, waitUntil: "domcontentloaded" });
  } catch (error) {
    problems.push(`In-app history: ${error.message}`);
  } finally {
    await historyPage.close();
  }

  return problems;
}
