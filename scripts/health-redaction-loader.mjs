import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import ts from "typescript";

function withExtension(base) {
  const candidates = [
    base,
    `${base}.ts`,
    `${base}.tsx`,
    `${base}.mjs`,
    `${base}.js`,
    path.join(base, "index.ts"),
  ];
  return candidates.find((candidate) => existsSync(candidate)) ?? null;
}

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..");
const tanstack = pathToFileURL(path.join(here, "health-redaction-tanstack.mjs")).href;
const db = pathToFileURL(path.join(here, "health-redaction-db.mjs")).href;

function aliasFile(specifier) {
  return withExtension(path.join(root, "src", specifier.slice(2)));
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier === "@tanstack/react-start" || specifier === "@tanstack/react-start/server") {
    return { url: tanstack, shortCircuit: true };
  }
  if (specifier === "@/lib/db") {
    return { url: db, shortCircuit: true };
  }
  if (specifier.startsWith("@/")) {
    const hit = aliasFile(specifier);
    if (!hit) throw new Error(`Cannot resolve ${specifier}`);
    return { url: pathToFileURL(hit).href, shortCircuit: true };
  }
  if (
    (specifier.startsWith("./") || specifier.startsWith("../")) &&
    context.parentURL?.includes("/src/")
  ) {
    const parent = fileURLToPath(context.parentURL);
    const hit = withExtension(path.resolve(path.dirname(parent), specifier));
    if (hit) return { url: pathToFileURL(hit).href, shortCircuit: true };
  }
  return nextResolve(specifier, context);
}

export async function load(url, context, nextLoad) {
  if (url.startsWith("file:") && (url.endsWith(".ts") || url.endsWith(".tsx"))) {
    const source = readFileSync(fileURLToPath(url), "utf8");
    const compiled = ts.transpileModule(source, {
      compilerOptions: {
        module: ts.ModuleKind.ESNext,
        target: ts.ScriptTarget.ES2022,
        jsx: ts.JsxEmit.ReactJSX,
        esModuleInterop: true,
      },
      fileName: url,
    }).outputText;
    const output = `const __vite_env = { SSR: true, DEV: false, MODE: "test", PROD: false };\n${compiled.replaceAll("import.meta.env", "__vite_env")}`;
    return { format: "module", source: output, shortCircuit: true };
  }
  return nextLoad(url, context);
}
