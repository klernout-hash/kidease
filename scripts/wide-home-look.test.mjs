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
    "@media (min-width: 600px) and (max-width: 899px) {",
    "@media (min-width: 744px) and (max-width: 899px) {",
    "@media (min-width: 900px) {",
    "@media (min-width: 1024px) {",
    "@media (min-width: 1024px) and (hover: hover) and (pointer: fine) {",
    "@media (min-width: 1200px) {",
    "@media (min-width: 1440px) {",
    "@media (min-width: 1700px) {",
    "@media (min-width: 2182px) {",
    "@media (min-width: 2444px) {",
    "@media (min-width: 2706px) {",
    "@media (min-width: 2968px) {",
    "@media (min-width: 3230px) {",
    "@media (min-width: 3492px) {",
    "@media (min-width: 3754px) {",
    "@media (min-width: 900px) and (max-width: 1359px) {",
    "@media (min-width: 900px) and (hover: none) {",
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

// Measured on airbnb.ca, 3 Dec 2026 (CSS px): viewport, side margin, cards across, card width, peek.
const AIRBNB = [
  [834, 24, 4, 188],
  [1024, 32, 5, 182],
  [1280, 32, 6, 193],
  [1512, 84, 7, 182],
  [1920, 48, 7, 250],
];

// What our rules give at a width: [cards across, card width in px, peek in px] for the website (a mouse).
function ours(width) {
  const block = wideBlock();
  if (width < 900) {
    const n = width >= 744 ? 4 : 3;
    // Under 900px the row runs edge to edge inside 24px margins: (100cqw - 12n + 12) / n.
    return [n, (width - 48 - (n === 4 ? 36 : 24)) / n, 12];
  }
  let n = 0;
  let peek = 0;
  for (const m of block.matchAll(/@media \(min-width: (\d+)px\) \{([\s\S]*?)\n\}/g)) {
    if (Number(m[1]) > width) continue;
    const rowN = m[2].match(/\.ke-rail--visual \{[^}]*--ke-row-n: (\d+);/);
    const rowPeek = m[2].match(/--ke-row-peek-px: (\d+)px;/);
    if (rowN) n = Number(rowN[1]);
    if (rowPeek) peek = Number(rowPeek[1]);
  }
  const margin = width >= 1024 ? 48 : 24;
  return [n, (width - margin - n * 12 - peek) / n, peek];
}

test("cards across match Airbnb at every width that was measured", () => {
  for (const [width, , across, cardWidth] of AIRBNB) {
    const [n, w, peek] = ours(width);
    assert.equal(n, across, `${width}: cards across`);
    assert.ok(peek >= 12, `${width}: a peek of the next card`);
    // Our margins differ a little from theirs, so the card is within a few px, not identical.
    assert.ok(Math.abs(w - cardWidth) <= 6, `${width}: card ${w.toFixed(1)} vs Airbnb ${cardWidth}`);
  }
});

test("between and beyond the measured widths a card stays about 176 to 288 wide", () => {
  for (let width = 600; width <= 3840; width += 1) {
    const [n, w] = ours(width);
    assert.ok(n >= 3, `${width}: ${n} across`);
    // The one exception is a small tablet (744 to 787 wide) at four across, where a card is 165 to 175.
    const floor = width >= 744 && width < 788 ? 164 : 175;
    assert.ok(w >= floor && w <= 288, `${width}: card ${w.toFixed(1)}`);
  }
  // One more card for every 262px past 1920.
  assert.deepEqual([1920, 2181, 2182, 2444, 3840].map((width) => ours(width)[0]), [7, 7, 8, 9, 14]);
});

test("the card width comes from the row, the margin and the peek; the photo stays 20:19", () => {
  const block = wideBlock();
  assert.match(block, /\.ke-rail--visual \.ke-rail-card \{\s*--ke-card-w: calc\(\(100cqw \+ var\(--ke-home-m\) - var\(--ke-row-n\) \* var\(--ke-row-gap\) - var\(--ke-row-peek-px\)\) \/ var\(--ke-row-n\)\);/);
  assert.match(block, /\.ke-rail--visual \{[^}]*margin-inline: calc\(-1 \* var\(--ke-home-m\)\);\s*padding-inline: var\(--ke-home-m\);/);
  assert.match(block, /--ke-home-m: 24px;/);
  assert.match(block, /@media \(min-width: 1024px\) and \(hover: hover\) and \(pointer: fine\) \{[^}]*--ke-home-m: 48px;/);
  // Tablets under 900px: three across from 600px, four from 744px, with the 20:19 photo.
  assert.match(block, /:not\(\.ke-rail--wide\) \.ke-rail-card \{\s*--ke-card-w: calc\(\(100cqw - 24px\) \/ 3\);/);
  assert.match(block, /:not\(\.ke-rail--wide\) \.ke-rail-card \{\s*--ke-card-w: calc\(\(100cqw - 36px\) \/ 4\);/);
  assert.match(block, /aspect-ratio: var\(--ke-card-photo-ratio\);/);
  assert.match(css, /--ke-card-photo-ratio: 20 \/ 19;/);
  assert.doesNotMatch(block, /aspect-ratio: 1 \/ 1/);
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
  // Wide cards: about one and a half times an ordinary card, from the same formula.
  assert.match(block, /\.ke-rail--wide \.ke-rail-card \{\s*--ke-card-w: calc\(\(100cqw \+ var\(--ke-home-m\) - var\(--ke-row-wide-n\) \* var\(--ke-row-gap\) - var\(--ke-row-peek-px\)\) \/ var\(--ke-row-wide-n\)\);/);
  assert.match(block, /--ke-row-n: 7; --ke-row-wide-n: 5;/);
});

test("section titles are 22px; round 36px controls; one arrow per row on touch", () => {
  const block = wideBlock();
  assert.match(block, /\.ke-listing-rail-title \{[^}]*font-size: 22px !important;\s*font-weight: 700;/);
  assert.match(block, /\.ke-listing-rail-arrow \{\s*width: 44px;[^}]*radial-gradient\(circle at center, var\(--ke-round-btn, var\(--color-surface-2\)\) 0 18px, transparent 18\.5px\);/);
  const touch = block.slice(block.indexOf("@media (min-width: 900px) and (hover: none) {"));
  assert.match(touch, /\.ke-listing-rail-head:has\(\.ke-see-all\) \.ke-listing-rail-arrows,[^{]*\.ke-listing-rail-arrows > button:first-child \{\s*display: none;/);
  assert.match(touch, /\.ke-see-all,[^{]*\.ke-listing-rail-arrow \{\s*width: 44px;[^}]*radial-gradient\(circle at center, #f7f7f7 0 18px, transparent 18\.5px\);/);
});
