// Same look on every page (approved 3 Dec 2026): white paper, the device font, one card
// style. Light theme only, and it never repaints a chart, a status or a badge colour.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
const start = css.indexOf("/* ke-paper-look:start");
const end = css.indexOf("/* ke-paper-look:end */");
const block = css.slice(start, end);

test("the block exists once and sits before the clean-look rules", () => {
  assert.ok(start > 0 && end > start);
  assert.equal(css.indexOf("ke-paper-look:start", end), -1);
  assert.ok(end < css.indexOf("Clean look. Every rule below"));
  assert.ok(!/draft/i.test(block));
});

test("every rule is light theme only", () => {
  const selectors = block.replace(/\/\*[\s\S]*?\*\//g, "").match(/^html[^{]*\{/gm) ?? [];
  assert.ok(selectors.length >= 10);
  for (const sel of selectors) assert.match(sel, /:not\(\[data-resolved-theme="dark"\]\):not\(\[data-theme="dark"\]\)/, sel);
});

test("the device font stack, without a web font", () => {
  assert.match(block, /--font-sans: -apple-system, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;/);
  assert.ok(!/Inter/.test(block));
  assert.match(block, /word-spacing: normal;/);
});

test("no chart, status or badge colour is set", () => {
  for (const name of ["--color-primary", "--color-ok", "--color-warn", "--color-danger", "--color-success", "--color-accent", "--chart"]) {
    assert.ok(!block.includes(`${name}:`), name);
  }
  for (const hex of ["#0c7a54", "#1a3790", "#b42318", "#b54708"]) assert.ok(!block.toLowerCase().includes(hex), hex);
});

test("pages with their own approved look are left alone", () => {
  assert.ok(!/\[data-ke="help-page"\],\n|\[data-ke="claim-page"\],\n/.test(block));
  const own = ':not(:has(> .ke-listing-page)):not(:has([data-ke="home-discovery-surface"], [data-ke="help-page"], [data-ke="claim-page"]))';
  assert.equal(block.split(own).length - 1, 3);
});
