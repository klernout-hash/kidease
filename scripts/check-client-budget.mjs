/**
 * Client JS budget. First set from the production build on 21 Nov 2026:
 * 854 files, 4,173,126 bytes gzip.
 * Re-measured 22 Nov 2026 after background checks, Recharts 3, the licensing
 * checklist and the staff job board: 878 files, 4,253,394 bytes gzip.
 * Re-measured 26 Nov 2026 from the production build of b1f3b07 (Owner Today
 * core loading and the Nov 26 security fixes): 800 files, 4,380,170 bytes gzip.
 * Re-measured 3 Dec 2026 from the CI production build of 3cc70d7 (the website
 * header nav, KidEase photos, the location fix and the phone home layout):
 * 856 files, 4,511,595 bytes gzip. Main alone was 4,506,788, 3KB under the old
 * cap of 4,510,000. Kyle approved raising the cap on 3 Dec 2026.
 * The caps sit about 3% above that measure. Raise them only with a new measure.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { gzipSync } from "node:zlib";

const MAX_JS_FILES = 905;
const MAX_GZIP_BYTES = 4_647_000;

const roots = [
  ".vercel/output/static/assets",
  ".output/public/assets",
  "dist/client/assets",
];

function measure(dir) {
  const names = readdirSync(dir).filter((name) => name.endsWith(".js") && statSync(join(dir, name)).isFile());
  let gzip = 0;
  for (const name of names) gzip += gzipSync(readFileSync(join(dir, name))).length;
  return { files: names.length, gzip };
}

const dir = roots.find((path) => existsSync(path));
if (!dir) {
  console.error("Client assets were not found. Run the production build first.");
  process.exit(1);
}
const { files, gzip } = measure(dir);
console.log(`Client JS: ${files} files, ${gzip} bytes gzip (${dir}).`);
if (files > MAX_JS_FILES || gzip > MAX_GZIP_BYTES) {
  console.error(`Client JS is over the budget (${MAX_JS_FILES} files, ${MAX_GZIP_BYTES} bytes gzip).`);
  process.exit(1);
}
