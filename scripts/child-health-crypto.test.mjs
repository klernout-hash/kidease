import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { openHealth, revealChildHealth, sealHealth } from "../src/lib/child-health-crypto.ts";

test("new health writes require a key and preserve text exactly", () => {
  const env = { CHILD_HEALTH_KEY: randomBytes(32).toString("base64") };
  const value = "  Allergy note\n";
  const sealed = sealHealth(value, env);
  assert.match(sealed, /^ke1:/);
  assert.equal(openHealth(sealed, env), value);
  assert.equal(sealHealth(sealed, env), sealed);
  assert.equal(openHealth(sealed, {}), "");
  assert.equal(openHealth("ke1:invalid", env), "");
  assert.throws(() => sealHealth("ke1:invalid", env), /unavailable/);
  assert.throws(() => sealHealth(value, {}), /unavailable/);
  assert.equal(sealHealth(" \n ", {}), null);
});

test("child reads open stored text alongside legacy text", () => {
  const env = { CHILD_HEALTH_KEY: randomBytes(32).toString("hex") };
  const row = {
    id: "test-child",
    allergies: sealHealth("allergy one, allergy two", env),
    medical_notes: "legacy note",
    medications: "ke1:damaged",
  };
  assert.deepEqual(revealChildHealth(row, env), {
    id: row.id, allergies: "allergy one, allergy two", medical_notes: "legacy note", medications: "",
  });
  assert.match(row.allergies, /^ke1:/);
});
