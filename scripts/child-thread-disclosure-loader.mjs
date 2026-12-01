import { existsSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = join(here, "..", "src");

const stubs = {
  "@tanstack/react-start": new URL("./child-thread-disclosure-start.mjs", import.meta.url).href,
  "@tanstack/react-start/server": new URL("./child-thread-disclosure-start.mjs", import.meta.url).href,
  "@/lib/db": new URL("./child-thread-disclosure-db.mjs", import.meta.url).href,
  "@/lib/auth/verify.server": new URL("./child-thread-disclosure-auth.mjs", import.meta.url).href,
  "@/lib/auth/server": new URL("./child-thread-disclosure-auth.mjs", import.meta.url).href,
};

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
  if (stubs[specifier]) return { url: stubs[specifier], shortCircuit: true };
  if (specifier.startsWith("@/")) {
    const file = asFile(join(srcRoot, specifier.slice(2)));
    if (!file) throw new Error(`Cannot resolve ${specifier}`);
    return nextResolve(pathToFileURL(file).href, context);
  }
  if ((specifier.startsWith("./") || specifier.startsWith("../")) && context.parentURL) {
    const file = asFile(join(dirname(fileURLToPath(context.parentURL)), specifier));
    if (file) return nextResolve(pathToFileURL(file).href, context);
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && (url.endsWith(".ts") || url.endsWith(".tsx"))) {
    const path = fileURLToPath(url);
    let source = readFileSync(path, "utf8");
    if (source.includes("import.meta.env")) {
      source = source.replaceAll("import.meta.env", "globalThis.__kideaseImportMetaEnv");
    }
    const js = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        esModuleInterop: true,
      },
      fileName: path,
    }).outputText;
    return { format: "module", source: js, shortCircuit: true };
  }
  return nextLoad(url, context);
}
