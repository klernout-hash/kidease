/**
 * Loads the government desk in this repo without installed packages.
 * Bare imports that are not on disk become a chainable stub.
 * The room-ratios function stays the one in gov-desk.ts; it is only re-exported.
 */
import { createRequire, stripTypeScriptTypes } from "node:module";
import { existsSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const srcRoot = join(dirname(fileURLToPath(import.meta.url)), "..", "src");
const require = createRequire(import.meta.url);

const STUB = `
const fn = function stubbed() { return proxy; };
const proxy = new Proxy(fn, {
  get(_target, prop) {
    if (prop === "then") return undefined;
    return proxy;
  },
  apply() { return proxy; },
  construct() { return proxy; },
});
export default proxy;
`;

function asFile(abs) {
  const tries = [abs, `${abs}.ts`, `${abs}.tsx`, `${abs}.mts`, `${abs}.mjs`, `${abs}.js`, join(abs, "index.ts"), join(abs, "index.tsx")];
  for (const file of tries) {
    if (existsSync(file) && statSync(file).isFile()) return file;
  }
  return null;
}

function bareMissing(specifier) {
  if (specifier.startsWith(".") || specifier.startsWith("/") || specifier.startsWith("node:") || specifier.startsWith("file:") || specifier.startsWith("@/") || specifier.startsWith("stub:")) {
    return false;
  }
  try {
    require.resolve(specifier);
    return false;
  } catch {
    return true;
  }
}

function rewriteMissingImports(source) {
  let n = 0;
  const replaced = source.replace(/import\s+([\s\S]*?)\s+from\s+["']([^"']+)["']/g, (full, clause, spec) => {
    if (!bareMissing(spec)) return full;
    const local = `__keStub${n++}`;
    const stub = `stub:${encodeURIComponent(spec)}`;
    const trimmed = clause.trim().replace(/\s+/g, " ");
    if (trimmed.startsWith("type ")) return "";
    if (trimmed.startsWith("* as ")) {
      const name = trimmed.slice("* as ".length).trim();
      return `import ${local} from "${stub}"; const ${name} = ${local}`;
    }
    if (trimmed.startsWith("{")) {
      return `import ${local} from "${stub}"; const ${trimmed} = ${local}`;
    }
    const mixed = trimmed.match(/^(\w+)\s*,\s*(\{.*\})$/);
    if (mixed) {
      return `import ${local} from "${stub}"; const ${mixed[1]} = ${local}; const ${mixed[2]} = ${local}`;
    }
    return `import ${trimmed} from "${stub}"`;
  });
  return replaced.replace(/import\s+["']([^"']+)["']/g, (full, spec) => {
    if (!bareMissing(spec)) return full;
    return `import "stub:${encodeURIComponent(spec)}"`;
  });
}

function textOf(source) {
  if (typeof source === "string") return source;
  if (source == null) return "";
  return Buffer.from(source).toString("utf8");
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("stub:")) return { url: specifier, shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const file = asFile(join(srcRoot, specifier.slice(2)));
    if (!file) throw new Error(`Cannot resolve ${specifier}`);
    return nextResolve(pathToFileURL(file).href, context);
  }
  if (bareMissing(specifier)) return { url: `stub:${encodeURIComponent(specifier)}`, shortCircuit: true };
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("stub:")) return { format: "module", shortCircuit: true, source: STUB };
  const loaded = await nextLoad(url, context);
  if (!url.includes("/src/")) return loaded;
  const typescript = /\.tsx?(?:$|\?)/.test(url);
  let source = textOf(loaded.source);
  if (typescript) source = stripTypeScriptTypes(source, { sourceMap: false });
  source = `import.meta.env ??= { SSR: false };\n${rewriteMissingImports(source)}`;
  if (url.includes("/gov-desk.ts")) source += "\nexport { ratiosPage };\n";
  if (!typescript && !url.includes("/gov-desk.ts")) return loaded;
  return { format: "module", shortCircuit: true, source };
}
