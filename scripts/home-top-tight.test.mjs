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
  assert.match(bubble, /<SmartMatchEntry card \/>[\s\S]*<ResumeVisitCard quiet short \/>[\s\S]*data-ke="desk-continue"/);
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

test("phones and tablets follow the approved draft: chips with the category pictures, no header, no age tiles", () => {
  const home = src("src/routes/index.tsx");
  assert.match(home, /data-ke="home-chips" className="ke-home-chips"[\s\S]*?<CareCategoryIcon id="all" \/>[\s\S]*?<CareCategoryIcon id="open" index=\{1\} \/>[\s\S]*?<HomeCareTypeRow compact toSearch /);
  const css = src("src/styles.css");
  const start = css.indexOf("/* The home top, as drawn in the approved draft, on every screen");
  const block = css.slice(start, css.indexOf("/* Home rows: one sizing rule", start));
  assert.ok(start > 0);
  // No header row on the phone and tablet home for anyone. A signed-in parent's unread
  // notifications count rides on the Me tab, and Me opens the Menu with the bell on top.
  assert.match(block, /@media \(max-width: 899px\) \{\s*html\[data-channel="app"\]:has\(\[data-ke="home-discovery-surface"\]\) \.ke-site-header \{\s*display: none;/);
  assert.match(src("scripts/desk-shell-viewports.mjs"), /phoneHome[\s\S]*home account tab missing/);
  assert.match(src("src/components/app-tab-bar.tsx"), /marker="me" badge=\{notificationBadge\}/);
  assert.match(block, /\.ke-home-chips \.ke-floating-category \{[^}]*flex-direction: row;[^}]*min-height: 44px;[^}]*border-radius: 999px;/);
  assert.match(block, /\[data-ke="explore-age-tiles"\],\s*\[data-ke="home-discovery-surface"\] \[data-ke="home-claim-strip"\]\[data-place="hero"\] \{\s*display: none !important;/);
  // The bubble says "Continue", as drawn; the full sentence is the hover title. No aria-label:
  // a label that differs from the visible word fails the accessibility check.
  assert.match(home, /<ResumeVisitCard quiet short \/>/);
  assert.match(home, /data-ke="desk-continue"\s*title=\{t\("resumeVisitPill"\)\}[\s\S]*?\{t\("homeContinue"\)\}/);
  assert.doesNotMatch(home, /data-ke="desk-continue"\s*aria-label/);
  // One spot is "1 spot open", not "1 spots open".
  assert.match(src("src/components/daycare-card.tsx"), /vacancy\.spots === 1 \? t\("spotOne"\) : t\("spots"\)/);
  // The "Run a daycare?" line is still there for guests, below the rows.
  assert.match(home, /<div data-ke="home-claim-strip-lower">\s*<HeroClaimStrip lower \/>/);
});

test("cards show Verified and the fee program as coloured words, only when earned", () => {
  const card = src("src/components/daycare-card.tsx");
  assert.match(card, /const cardVerified = showLicenceVerifiedBadge\(item\);/);
  assert.match(card, /const cardFeeProgram = subsidy \? /);
  assert.match(card, /\{cardVerified \|\| cardFeeProgram \? \(\s*<p [^>]*data-ke="card-badges">/);
  assert.match(card, /text-primary" data-ke="card-badge-verified">\{t\("badgeVerified"\)\}/);
  assert.match(card, /text-ok" data-ke="card-badge-fee">\{cardFeeProgram\}/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    assert.ok(JSON.parse(src(`src/lib/i18n/${lang}.json`)).badgeVerified, lang);
  }
  assert.match(src("src/lib/copy-en.ts"), /\n {4}badgeVerified: "Verified",/);
  assert.match(src("src/lib/copy-fr.ts"), /\n {4}badgeVerified: "Vérifié",/);
});

test("photos in rows of cards stay still unless someone taps a dot", () => {
  const carousel = src("src/components/photo-carousel.tsx");
  assert.match(carousel, /if \(still \|\| list\.length < 2 \|\| !onScreen\) return;/);
  assert.match(carousel, /useOnScreen\(frame, list\.length > 1 && !still\)/);
  assert.match(src("src/components/daycare-card.tsx"), /className="ke-card-photo"\s*still\s*\/>/);
});
