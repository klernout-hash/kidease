// A signed-in parent with no chosen place saw the location card appear after load and push
// the rows down (3 Dec 2026). The card's space is now held, invisible, while the account
// is checked.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { shouldShowLocationPrompt } from "../src/lib/location-prompt.ts";

const src = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const base = { source: "ip", chosen: false, snoozedUntil: 0, now: 1, role: "parent", city: "Regina" };

test("the rule still hides the card while the account is checked", () => {
  assert.equal(shouldShowLocationPrompt({ ...base, accountPending: true }), false);
  assert.equal(shouldShowLocationPrompt({ ...base, accountPending: false }), true);
});

test("the space is held, unseen and unreachable, while the account is checked", () => {
  const card = src("src/components/location-prompt.tsx");
  assert.match(card, /const holdSpace = accountPending && shouldShowLocationPrompt\(\{ \.\.\.promptInput, accountPending: false \}\);/);
  assert.match(card, /if \(!holdSpace && !shouldShowLocationPrompt\(promptInput\)\)/);
  assert.match(card, /data-pending=\{holdSpace \? "1" : undefined\}/);
  assert.match(card, /aria-hidden=\{holdSpace \? true : undefined\}/);
  assert.match(card, /inert=\{holdSpace \? true : undefined\}/);
  const css = src("src/styles.css");
  assert.match(css, /\[data-ke="place-prompt"\]\[data-pending="1"\] \{\s*visibility: hidden;/);
  // A device that already chose a place still hides it before first paint.
  assert.match(css, /html\[data-place-prompt="off"\] \[data-ke="place-prompt"\] \{\s*display: none !important;/);
});
