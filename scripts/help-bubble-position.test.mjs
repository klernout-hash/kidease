import assert from "node:assert/strict";
import { test } from "node:test";
import {
  clamp,
  isHelpDrag,
  parseHelpPosition,
  serializeHelpPosition,
  snapSide,
} from "../src/lib/help-bubble-position.ts";

test("the closest dock follows the bubble's centre, with ties on the right", () => {
  assert.equal(snapSide(194, 195), "left");
  assert.equal(snapSide(195, 195), "right");
  assert.equal(snapSide(240, 195), "right");
});

test("clamping keeps the leading edge in bounds even if the available space is too small", () => {
  assert.equal(clamp(5, 60, 300), 60);
  assert.equal(clamp(200, 60, 300), 200);
  assert.equal(clamp(400, 60, 300), 300);
  assert.equal(clamp(100, 60, 40), 60);
});

test("pointer slop uses total distance including diagonal movement", () => {
  assert.equal(isHelpDrag(6, 0), false);
  assert.equal(isHelpDrag(4, 4), false);
  assert.equal(isHelpDrag(-5, 5), true);
});

test("stored positions round-trip and invalid preferences fall back safely", () => {
  for (const position of [{ side: "left", y: 0 }, { side: "right", y: 0.37 }, { side: "left", y: 1 }]) {
    assert.deepEqual(parseHelpPosition(serializeHelpPosition(position)), position);
  }
  for (const raw of [null, "", "{", "[]", "null", '{"side":"top","y":0}', '{"side":"left","y":"0"}',
    '{"side":"left","y":1e999}', '{"side":"right","y":1.01}', '{"side":"right","y":-0.01}']) {
    assert.equal(parseHelpPosition(raw), null);
  }
});
