/**
 * Test-only resolver: "@/x" -> src/x.ts (via alias-loader rules) and
 * extensionless relative imports ("./company") -> "./company.ts".
 * Lets Node tests load app modules such as src/lib/legal-copy.ts.
 */
import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve as resolvePath } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "src");

function asFile(abs) {
  for (const file of [abs, `${abs}.ts`, `${abs}.tsx`, `${abs}.mjs`, `${abs}.js`, join(abs, "index.ts")]) {
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const file = asFile(join(srcRoot, specifier.slice(2)));
    if (file) return nextResolve(pathToFileURL(file).href, context);
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL?.startsWith("file:")) {
    const base = dirname(fileURLToPath(context.parentURL));
    const file = asFile(resolvePath(base, specifier));
    if (file) return nextResolve(pathToFileURL(file).href, context);
  }
  return nextResolve(specifier, context);
}
