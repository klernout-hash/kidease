/**
 * Load the auth server under plain Node. Vite normally rewrites
 * `import.meta.env` and inlines `import.meta.glob` for the migration SQL.
 * This loader does those two rewrites and leaves the auth modules themselves
 * unchanged.
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const srcRoot = join(root, "src");

function migrationMap() {
  const dir = join(root, "migrations");
  const out = {};
  for (const name of readdirSync(dir)) {
    if (!name.endsWith(".sql")) continue;
    out[`/migrations/${name}`] = readFileSync(join(dir, name), "utf8");
  }
  return out;
}

const migrationsLiteral = JSON.stringify(migrationMap());

function asFile(abs) {
  const tries = [
    abs,
    `${abs}.ts`,
    `${abs}.tsx`,
    `${abs}.mts`,
    `${abs}.mjs`,
    `${abs}.js`,
    join(abs, "index.ts"),
    join(abs, "index.tsx"),
  ];
  for (const file of tries) {
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const file = asFile(join(srcRoot, specifier.slice(2)));
    if (!file) throw new Error(`Cannot resolve ${specifier}`);
    return { url: pathToFileURL(file).href, shortCircuit: true };
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL) {
    const file = asFile(join(dirname(fileURLToPath(context.parentURL)), specifier));
    if (file) return { url: pathToFileURL(file).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.includes("/node_modules/")) return nextLoad(url, context);
  let path = "";
  try {
    path = fileURLToPath(url);
  } catch {
    return nextLoad(url, context);
  }
  if (!path.endsWith(".ts") && !path.endsWith(".tsx") && !path.endsWith(".mts")) {
    return nextLoad(url, context);
  }
  let source = readFileSync(path, "utf8");
  if (path.endsWith(`${join("src", "lib", "server", "pglite-sql.ts")}`)) {
    // A function replacement so `$` inside migration SQL stays literal.
    source = source.replace(/import\.meta\.glob\(\s*"\/migrations\/\*\.sql"[\s\S]*?\)/, () => migrationsLiteral);
  }
  source = source.replaceAll("import.meta.env", "globalThis.__kideaseViteEnv");
  const compiled = ts.transpileModule(source, {
    compilerOptions: {
      module: ts.ModuleKind.ES2022,
      target: ts.ScriptTarget.ES2022,
      jsx: ts.JsxEmit.React,
    },
    fileName: path,
  }).outputText;
  return { format: "module", source: compiled, shortCircuit: true };
}
