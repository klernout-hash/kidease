/**
 * Anchor targets for the guided tour. The bubble must point at the search pill,
 * and a replay from Help must open that tour from step 1 even after it was seen.
 * Geometry runs in Chromium when the browser is installed. The decisions run either way.
 */
import assert from "node:assert/strict";
import test from "node:test";
import { chromium } from "playwright";
import {
  EMPTY_ONBOARDING,
  SEARCH_WHERE_ANCHOR,
  WELCOME_PARENT,
  WELCOME_PROVIDER,
  markSeen,
  openingAnchor,
  presentCoachSteps,
  replayDecision,
  replayOpens,
  targetBoxUsable,
  welcomeSlides,
} from "../src/lib/first-run.ts";

const SEARCH_PILL = `<!doctype html><meta charset="utf-8"><body style="margin:0">
<button data-tour="search-where" data-search-entry style="display:block;width:min(100%,45rem);height:56px;margin:auto">Find child care near you</button>
<button data-ke="help-button" style="width:72px;height:44px">Help</button>
</body>`;

const HELP = `<!doctype html><meta charset="utf-8"><body style="margin:0">
<button data-ke="help-button" style="width:88px;height:44px">Help</button>
<a data-ke="header-avatar" style="display:inline-grid;width:48px;height:48px">Account</a>
</body>`;

const PROVIDER_PHONE = `<!doctype html><meta charset="utf-8"><body style="margin:0">
<nav style="display:none"><a data-nav="today" style="display:inline-block;width:160px;height:44px">Today</a></nav>
<section data-tour="provider-attendance" style="width:350px;height:900px">page</section>
<h2 data-tour="provider-today" id="today" style="width:180px;height:40px">Aujourd’hui</h2>
</body>`;

function selectorsFor(steps) {
  return [...new Set(steps.flatMap((step) => (step.anchors ? [...step.anchors] : step.anchor ? [step.anchor] : [])))];
}

async function measure(page, selectors) {
  return page.evaluate((wanted) => {
    const out = {};
    for (const sel of wanted) {
      out[sel] = [...document.querySelectorAll(sel)].map((node) => {
        const style = getComputedStyle(node);
        const rect = node.getBoundingClientRect();
        return {
          display: style.display,
          visibility: style.visibility,
          width: rect.width,
          height: rect.height,
          left: rect.left,
          top: rect.top,
        };
      });
    }
    return out;
  }, selectors);
}

function presentFrom(raw) {
  return (selector) => (raw[selector] || []).some((box) => targetBoxUsable(box, box));
}

function firstBox(raw, selector) {
  return (raw[selector] || []).find((box) => targetBoxUsable(box, box)) || null;
}

async function launch() {
  return chromium.launch({ headless: true, args: ["--no-sandbox", "--disable-dev-shm-usage"] });
}

test("replay from Help starts the home tour, and a seen tour still opens", () => {
  const seen = markSeen(markSeen(EMPTY_ONBOARDING, WELCOME_PARENT), WELCOME_PROVIDER);
  assert.equal(replayOpens(WELCOME_PARENT, true, seen), true);
  assert.equal(replayOpens(WELCOME_PROVIDER, true, seen), true);
  assert.deepEqual(replayDecision(WELCOME_PARENT, "/help", "", false), { action: "go", path: "/" });
  assert.deepEqual(replayDecision(WELCOME_PROVIDER, "/fr/help", "", false), { action: "go", path: "/provider?desk=today" });
  assert.equal(presentCoachSteps(welcomeSlides(WELCOME_PARENT), (selector) => selector.includes("help-button")).length, 0);
});

test("the search step anchors the pill on desktop and phone", async (t) => {
  let browser;
  try {
    browser = await launch();
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    if (/Executable doesn't exist|browserType\.launch|Failed to launch/i.test(message)) {
      t.skip(`chromium is not installed (${message.slice(0, 120)})`);
      return;
    }
    throw err;
  }
  try {
    const slides = welcomeSlides(WELCOME_PARENT);
    const page = await browser.newPage({ viewport: { width: 1280, height: 800 } });
    for (const [width, height] of [[1280, 800], [390, 844]]) {
      await page.setViewportSize({ width, height });
      await page.setContent(SEARCH_PILL);
      const pageBoxes = await measure(page, [SEARCH_WHERE_ANCHOR]);
      const pill = firstBox(pageBoxes, SEARCH_WHERE_ANCHOR);
      assert.ok(pill);
      assert.equal(pill.width, Math.min(720, width));
      assert.equal(pill.left + pill.width / 2, width / 2);
      assert.equal(openingAnchor(slides, presentFrom(pageBoxes)), SEARCH_WHERE_ANCHOR);
    }

    await page.setContent(HELP);
    const help = await measure(page, selectorsFor(slides));
    const helpPresent = presentFrom(help);
    assert.equal(openingAnchor(slides, helpPresent), null);
    const helpShown = presentCoachSteps(slides, helpPresent);
    assert.ok(helpShown.every((step) => step.title.en !== "Search here"));
    assert.deepEqual(replayDecision(WELCOME_PARENT, "/help", "", helpPresent(SEARCH_WHERE_ANCHOR)), { action: "go", path: "/" });
    await page.setContent(`<!doctype html><body style="margin:0"><button data-ke="help-button" style="width:88px;height:44px">Help</button></body>`);
    const codaOnly = await measure(page, selectorsFor(slides));
    assert.equal(presentCoachSteps(slides, presentFrom(codaOnly)).length, 0);

    await page.setContent(PROVIDER_PHONE);
    const providerSlides = welcomeSlides(WELCOME_PROVIDER);
    const provider = await measure(page, selectorsFor(providerSlides));
    assert.equal(openingAnchor(providerSlides, presentFrom(provider)), '[data-tour="provider-today"]');
    const today = firstBox(provider, '[data-tour="provider-today"]');
    assert.ok(today && today.height < 80, "Today points at the heading, not the whole page");
    await page.close();
  } finally {
    await browser.close();
  }
});
