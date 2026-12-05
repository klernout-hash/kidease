import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

// Kyle, 3 Dec 2026: "Still has a bottom menu like a phone. This is a website."
// Approved: the four links in the middle of the top header, logo 36px with a 22px name,
// header 72px, search bar 850 x 66, side margins 48px.
const WEBSITE = "@media (min-width: 1024px) and (hover: hover) and (pointer: fine)";
const SCOPE = 'html:not([data-runtime="ios"]):not([data-runtime="android"])';

test("the website has no bottom bar: the tabs sit in the top header", () => {
  const css = src("src/styles.css");
  const start = css.indexOf("ke-website-nav:start");
  const end = css.indexOf("ke-website-nav:end");
  assert.ok(start > 0 && end > start);
  const block = css.slice(start, end);
  // Same layer as the "every width" bottom-bar rules, or these would lose to them.
  const layerStart = css.lastIndexOf("@layer base {", start);
  assert.ok(layerStart > 0 && css.indexOf('html[data-desk="1"] [data-ke="app-tab-bar"] {', layerStart) < start);
  assert.ok(block.includes(WEBSITE));
  assert.ok(block.includes(`${SCOPE} [data-ke="app-tab-bar"] {`));
  assert.match(block, /top: var\(--ke-view-as-h, 0px\) !important;\s*bottom: auto !important;\s*left: 50% !important;/);
  assert.match(block, /height: 72px !important;/);
  // Under every sheet and dialog, just above the header.
  assert.match(block, /z-index: 41 !important;/);
  // No room is left at the bottom of the page for a bar that is not there.
  assert.match(block, /\[data-ke="shell-frame"\] \{\s*padding-bottom: 0 !important;/);
  // The listing page shows the header on the website, so the links are never floating alone.
  assert.match(block, /:has\(\.ke-listing-page\) header\.ke-site-header \{\s*display: block !important;/);
  // A narrow laptop window: the links sit beside the logo, clear of the right-hand buttons.
  assert.match(block, /@media \(min-width: 1024px\) and \(max-width: 1279px\) and \(hover: hover\) and \(pointer: fine\) \{[\s\S]*left: 200px !important;\s*transform: none !important;/);
});

test("phones, tablets and the store apps keep the bottom bar", () => {
  const css = src("src/styles.css");
  // The bottom bar rule is still there for every other screen.
  assert.match(css, /html\[data-desk="1"\] \[data-ke="app-tab-bar"\] \{\s*position: fixed !important;[\s\S]*?bottom: 0 !important;/);
  // Every website rule needs a mouse and 1024px, and never applies inside the iOS or Android app.
  const start = css.indexOf("ke-website-nav:start");
  const layered = css.slice(start, css.indexOf("ke-website-nav:end"));
  const drawn = css.slice(css.indexOf("/* The website on a laptop or desktop (see ke-website-nav above)"), css.indexOf("Clean look. Every rule below"));
  for (const block of [layered, drawn]) {
    const medias = block.match(/@media [^{]+\{/g) ?? [];
    assert.ok(medias.length >= 2);
    for (const media of medias) assert.match(media, /\(min-width: 1024px\)[^{]*\(hover: hover\) and \(pointer: fine\)/);
    const selectors = block.replace(/\/\*[\s\S]*?\*\//g, "").match(/^\s*html[^{\n]*\{$/gm) ?? [];
    assert.ok(selectors.length >= 5);
    for (const selector of selectors) {
      assert.ok(selector.trim().replace('html[data-desk="1"]', "html").startsWith(SCOPE), selector);
    }
  }
});

test("website sizes are the approved ones", () => {
  const css = src("src/styles.css");
  const start = css.indexOf("/* The website on a laptop or desktop (see ke-website-nav above)");
  assert.ok(start > 0);
  const block = css.slice(start, css.indexOf("Clean look. Every rule below", start));
  assert.match(block, /\.ke-site-header \.ke-gutter \{\s*min-height: 72px;/);
  assert.match(block, /\[data-ke-mark\] img \{\s*width: 36px !important;\s*height: 36px !important;/);
  assert.match(block, /\[data-ke-mark\] > span:last-child \{[^}]*font-size: 22px !important;/);
  assert.match(block, /\.ke-gutter \{\s*padding-left: max\(48px, env\(safe-area-inset-left, 0px\)\);\s*padding-right: max\(48px, env\(safe-area-inset-right, 0px\)\);/);
  assert.match(block, /\[data-ke="msv2-home"\] \{\s*max-width: 850px;/);
  assert.match(block, /\[data-ke="msv2-pill"\] \{\s*min-height: 66px;/);
  // The links are plain text links, each as wide as its own word.
  assert.match(block, /\[data-ke="app-tab"\] \{\s*flex: 0 0 auto;\s*width: auto;\s*flex-direction: row;/);
  assert.match(block, /\[data-ke="app-tab"\] > span:last-child \{[^}]*font-size: 15px !important;/);
});

test("the end-to-end checks expect a top nav on the website and a bottom bar elsewhere", () => {
  const shell = src("scripts/desk-shell-viewports.mjs");
  assert.match(shell, /const website = matchMedia\("\(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\)"\)\.matches;/);
  assert.match(shell, /not a top nav/);
  assert.match(shell, /top nav over the header buttons/);
  assert.match(shell, /not a bottom bar/);
  assert.match(src("scripts/store-viewports.mjs"), /websiteNav && box\.top > 8/);
});
