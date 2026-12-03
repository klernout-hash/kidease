import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

/**
 * Kyle's phone screenshot (2 Dec 2026): the rows started more than halfway down the
 * screen. The home top is now tight: one bubble under the search bar, and no drawn
 * headline on phones and tablets.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

test("Find my match and Continue share one bubble under the search bar", () => {
  const home = src("src/routes/index.tsx");
  const bubble = home.slice(home.indexOf('data-ke="home-hero-pills"'), home.indexOf("<ExploreAgeTiles"));
  assert.match(home, /className="ke-home-bubble /);
  assert.match(bubble, /<SmartMatchEntry card \/>[\s\S]*<ResumeVisitCard quiet \/>[\s\S]*data-ke="desk-continue"/);
  // The AI button is no longer on a row of its own above the bubble.
  assert.equal((home.match(/<SmartMatchEntry card \/>/g) ?? []).length, 1);
  const css = src("src/styles.css");
  assert.match(css, /\.ke-home-bubble \{[^}]*flex-wrap: nowrap;[^}]*border-radius: 999px;/);
  assert.match(css, /\.ke-home-bubble \[data-ke="smart-match-open"\],[\s\S]*?min-height: 44px;/);
});

test("phones and tablets do not draw the headline, but it stays in the page", () => {
  const css = src("src/styles.css");
  const start = css.indexOf("/* Home top, tight like Airbnb");
  const block = css.slice(start, css.indexOf("/* Home rows: one sizing rule", start));
  assert.match(block, /@media \(max-width: 899px\) \{\s*\[data-ke="home-discovery-surface"\] \.ke-desk-title,\s*\[data-ke="home-discovery-surface"\] \.ke-desk-eyebrow \{[^}]*clip-path: inset\(50%\);/);
  assert.doesNotMatch(block, /display: none[^}]*\}\s*$/);
  assert.doesNotMatch(block, /\.ke-desk-title[^{]*\{[^}]*display: none/);
  // The h1 is still rendered for screen readers and search engines.
  assert.match(src("src/routes/index.tsx"), /<h1 className="ke-desk-title /);
});
