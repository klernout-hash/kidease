/**
 * Hard-coded EN/FR ternaries (`fr ? "…" : "…"`) show English to every other
 * language. scripts/hardcoded-copy-baseline.json records how many each desk
 * file still has; the test fails when a file gains one or a new file starts.
 * Move strings into copy-en / copy-fr and the 8 packs, then lower the count:
 *   node scripts/hardcoded-copy-lib.mjs --write
 */
import { readdirSync, readFileSync, statSync, writeFileSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const BASELINE = join(root, "scripts/hardcoded-copy-baseline.json");
// A locale argument (`? "fr" : "en"`) is not user-visible copy.
const PATTERN = /(?:\bfr|\bfrench|\bisFr|locale === "fr")\s*\?\s*["'`](?!fr["'`]\s*:\s*["'`]en["'`])/g;

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (path.endsWith(".tsx")) out.push(path);
  }
  return out;
}

export function countHardcodedCopy() {
  const counts = {};
  for (const file of [...walk(join(root, "src/components")), ...walk(join(root, "src/routes"))].sort()) {
    const n = (readFileSync(file, "utf8").match(PATTERN) || []).length;
    if (n) counts[relative(root, file)] = n;
  }
  return counts;
}

if (process.argv.includes("--write")) {
  writeFileSync(BASELINE, `${JSON.stringify(countHardcodedCopy(), null, 2)}\n`);
}
