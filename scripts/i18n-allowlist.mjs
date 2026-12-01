/**
 * Write or refresh scripts/i18n-allowlist/<code>.json: the keys a shipped pack
 * keeps identical to English. Reviewed entries in `same` stay `same` while the
 * value is still identical; everything else identical lands in `todo`.
 * Entries that are now translated are dropped.
 *
 *   node --experimental-strip-types scripts/i18n-allowlist.mjs            # report, write nothing
 *   node --experimental-strip-types scripts/i18n-allowlist.mjs --write    # every shipped locale
 *   node --experimental-strip-types scripts/i18n-allowlist.mjs --write hi bn
 *
 * Move a key from `todo` to `same` only after a native speaker confirms the
 * English spelling is right in that language (a cognate such as de "Name").
 */
import { writeFileSync } from "node:fs";
import { join } from "node:path";
import { en } from "../src/lib/copy-en.ts";
import { ALLOWLIST_DIR, globalAllow, identicalKeys, loadPack, localeAllow, shippedLocales } from "./lang-matrix-lib.mjs";

const argv = process.argv.slice(2);
const write = argv.includes("--write");
const wanted = argv.filter((a) => !a.startsWith("--"));
const codes = shippedLocales().filter((c) => c !== "en" && (!wanted.length || wanted.includes(c)));
const allow = globalAllow();

export function allowlistFor(code, pack, previous = localeAllow(code)) {
  const same = {};
  const todo = {};
  for (const key of identicalKeys(pack, en, allow).sort()) {
    if (key in previous.same) same[key] = en[key];
    else todo[key] = en[key];
  }
  return { same, todo };
}

for (const code of codes) {
  const pack = await loadPack(code);
  if (!pack) {
    console.log(`${code}: no pack`);
    continue;
  }
  const prev = localeAllow(code);
  const next = allowlistFor(code, pack, prev);
  const dropped = [...Object.keys(prev.same), ...Object.keys(prev.todo)].filter((k) => !(k in next.same) && !(k in next.todo));
  console.log(`${code}: ${Object.keys(next.same).length} same, ${Object.keys(next.todo).length} todo${dropped.length ? `, ${dropped.length} now translated` : ""}`);
  if (write) {
    const body = {
      $comment: `Keys the ${code} pack keeps identical to English. same = reviewed, correct in ${code}. todo = not translated yet (shown as "untranslated" by the language matrix). Regenerate with: node --experimental-strip-types scripts/i18n-allowlist.mjs --write ${code}`,
      same: next.same,
      todo: next.todo,
    };
    writeFileSync(join(ALLOWLIST_DIR, `${code}.json`), `${JSON.stringify(body, null, 2)}\n`);
  }
}
