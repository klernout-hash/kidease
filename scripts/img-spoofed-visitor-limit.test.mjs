/**
 * Runs scripts/img-spoofed-visitor-limit.spec.mjs (from #1203) in its own
 * Node process. The spec swaps out `sharp` with `mock.module` and loads
 * server modules that use the `@/` alias, so it needs
 * --experimental-test-module-mocks and the test alias hook. `npm test` runs
 * every file without those flags, so this file adds them for this one spec.
 */
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
// A child started from inside `node --test` would otherwise report to the parent runner.
const env = { ...process.env };
delete env.NODE_TEST_CONTEXT;

test("listing-image and qc-contact limits hold against a rotating Cf-Connecting-Ip", () => {
  const run = spawnSync(
    process.execPath,
    [
      "--experimental-strip-types",
      "--no-warnings",
      "--experimental-test-module-mocks",
      "--import",
      "./scripts/test-alias-register.mjs",
      "--test",
      "--test-reporter=spec",
      "scripts/img-spoofed-visitor-limit.spec.mjs",
    ],
    { cwd: root, encoding: "utf8", env, timeout: 240_000 },
  );
  assert.equal(run.status, 0, `spec failed (status ${run.status}, signal ${run.signal})\n${run.stdout}\n${run.stderr}`);
  assert.match(run.stdout, /pass [1-9]/);
  assert.doesNotMatch(run.stdout, /fail [1-9]/);
});
