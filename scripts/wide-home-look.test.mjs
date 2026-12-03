import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const css = readFileSync(join(root, "src/styles.css"), "utf8");

// Kyle, 3 Dec 2026, on the tablet and laptop home getting the approved phone look:
// "Yes they should. Same scale / aspect ratio as airbnb." These guards pin that build.

function wideBlock() {
  const start = css.indexOf("/* ke-wide-home:start");
  const end = css.indexOf("/* ke-wide-home:end */");
  assert.ok(start > 0 && end > start, "the wide home block exists");
  return css.slice(start, end);
}

test("the wide look starts at 900px and sits before the clean-look rules", () => {
  const block = wideBlock();
  const medias = block.match(/@media [^{]+\{/g) ?? [];
  assert.deepEqual(medias, [
    "@media (min-width: 900px) {",
    "@media (min-width: 1200px) {",
    "@media (min-width: 900px) and (max-width: 1359px) {",
    "@media (min-width: 1700px) {",
    "@media (min-width: 900px) and (hover: none) {",
    "@media (min-width: 900px) and (max-width: 1023px) {",
  ]);
  assert.ok(css.indexOf("/* ke-wide-home:end */") < css.indexOf("Clean look. Every rule below"));
  assert.ok(css.indexOf("/* ke-phone-home:end */") < css.indexOf("/* ke-wide-home:start"));
});

test("white page and the system font on the home page, light theme only", () => {
  const block = wideBlock();
  assert.match(block, /html\[data-desk="1"\]:not\(\[data-resolved-theme="dark"\]\):has\(\[data-ke="home-discovery-surface"\]\) \{\s*--color-bg: #ffffff;[^}]*--color-fg: #222222;\s*--color-muted: #6a6a6a;/);
  assert.match(block, /:has\(\[data-ke="home-discovery-surface"\]\) \{\s*--font-sans: -apple-system, "SF Pro Text"/);
  // The old font's word-space fix is off on the whole home page, header included.
  assert.match(block, /:has\(\[data-ke="home-discovery-surface"\]\) :where\(body, button, a,[^)]*\) \{\s*word-spacing: normal;/);
  assert.match(block, /\[data-ke="home-search-hero"\] \{\s*border: 0;\s*background: transparent;/);
});

test("the cards-across rule is untouched: six from 900, seven from 1200, eight from 1700", () => {
  assert.match(css, /@media \(min-width: 900px\) \{\s*\[data-ke="home-discovery-surface"\] \.ke-rail--visual \{ --ke-row-n: 6; --ke-row-peek: 0; --ke-row-gaps: 5; \}/);
  assert.match(css, /@media \(min-width: 1200px\) \{\s*\[data-ke="home-discovery-surface"\] \.ke-rail--visual \{ --ke-row-n: 7; --ke-row-gaps: 6; \}/);
  assert.match(css, /@media \(min-width: 1700px\) \{\s*\[data-ke="home-discovery-surface"\] \.ke-rail--visual \{ --ke-row-n: 8; --ke-row-gaps: 7;/);
  const block = wideBlock();
  // The wide block never sets a card width for the ordinary rows, and keeps the 20:19 photo.
  assert.doesNotMatch(block, /\.ke-rail--visual \.ke-rail-card \{\s*--ke-card-w:/);
  assert.doesNotMatch(block, /aspect-ratio/);
  assert.doesNotMatch(block, /--ke-row-n|--ke-row-peek|--ke-row-gaps/);
});

test("the phone's card: 14px corners, 15px name, two 14px grey lines, a green fact", () => {
  const block = wideBlock();
  assert.match(block, /\.ke-rail-card \.ke-photo-frame,[^{]*\.ke-rail-card \.ke-card-photo,[^{]*\.ke-rail-more \.ke-card-photo \{\s*border-radius: 14px;/);
  assert.match(block, /\.ke-rail-card h3 \{[^}]*font-size: 15px !important;\s*font-weight: 600;\s*line-height: 19px;/);
  assert.match(block, /\[data-ke="card-area"\],[^{]*\[data-ke="card-badges"\],[^{]*\[data-ke="card-open-spots"\],[^{]*\[data-ke="photo-dots"\] \{\s*display: none;/);
  assert.match(block, /\[data-ke="card-phone-lines"\] \{\s*display: block;/);
  assert.match(block, /\[data-ke="card-phone-fact"\] \{\s*color: var\(--color-ok\);/);
  assert.match(block, /\.ke-rail--visual \{\s*--ke-row-gap: 12px;\s*--ke-card-text: 88px;/);
});

test("the same sections as the phone: Continue card, promo cards, the search-based row", () => {
  const block = wideBlock();
  assert.match(block, /\.ke-home-bubble \{\s*display: none;/);
  assert.match(block, /\.ke-home-continue \{\s*display: flex;[^}]*max-width: 440px;[^}]*border-radius: 24px;/);
  assert.match(block, /\.ke-home-promos \{\s*display: flex;\s*order: 1;/);
  assert.match(block, /\.ke-home-promo \{\s*display: flex;\s*flex: 0 0 380px;[^}]*border-radius: 24px;/);
  assert.match(block, /\.ke-home-based-on \{\s*display: block;\s*order: 1;/);
  assert.match(block, /\[data-ke="home-claim-strip-lower"\] \{\s*display: none;/);
  // Wide cards: four across, five from 1200px, six from 1700px.
  assert.match(block, /\.ke-rail--wide \.ke-rail-card \{\s*--ke-card-w: calc\(\(100cqw - 3 \* var\(--ke-row-gap\)\) \/ 4\);/);
  assert.match(block, /\.ke-rail--wide \.ke-rail-card \{\s*--ke-card-w: calc\(\(100cqw - 4 \* var\(--ke-row-gap\)\) \/ 5\);/);
  assert.match(block, /\.ke-rail--wide \.ke-rail-card \{\s*--ke-card-w: calc\(\(100cqw - 5 \* var\(--ke-row-gap\)\) \/ 6\);/);
});

test("section titles are 22px; round 36px controls; one arrow per row on touch", () => {
  const block = wideBlock();
  assert.match(block, /\.ke-listing-rail-title \{[^}]*font-size: 22px !important;\s*font-weight: 700;/);
  assert.match(block, /\.ke-listing-rail-arrow \{\s*width: 44px;[^}]*radial-gradient\(circle at center, var\(--ke-round-btn, var\(--color-surface-2\)\) 0 18px, transparent 18\.5px\);/);
  const touch = block.slice(block.indexOf("@media (min-width: 900px) and (hover: none) {"));
  assert.match(touch, /\.ke-listing-rail-head:has\(\.ke-see-all\) \.ke-listing-rail-arrows,[^{]*\.ke-listing-rail-arrows > button:first-child \{\s*display: none;/);
  assert.match(touch, /\.ke-see-all,[^{]*\.ke-listing-rail-arrow \{\s*width: 44px;[^}]*radial-gradient\(circle at center, #f7f7f7 0 18px, transparent 18\.5px\);/);
});
