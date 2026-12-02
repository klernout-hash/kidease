import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

test("desk headers never format today's date straight into hydrated text", () => {
  const part = src("src/components/device-date.tsx");
  // Server text is kept through hydration, then replaced from the device clock.
  assert.match(part, /suppressHydrationWarning/);
  assert.match(part, /key=\{mounted \? "device" : "server"\}/);
  assert.match(part, /useEffect\(\(\) => setMounted\(true\), \[\]\)/);
  const today = src("src/components/host-style-today.tsx");
  assert.match(today, /const dateLabel = <DeviceDate /);
  assert.doesNotMatch(today, /const dateLabel = \(now \?\? new Date\(\)\)\.toLocaleDateString/);
  const provider = src("src/routes/provider.tsx");
  assert.match(provider, /eyebrow=\{<DeviceDate /);
  assert.doesNotMatch(provider, /eyebrow=\{new Date\(\)\.toLocale/);
});
