/**
 * Resolve the repo's `@/` alias when Node runs TypeScript tests directly.
 * Vite does this at build time. The test process does not.
 */
export async function load(url, context, nextLoad) {
  const result = await nextLoad(url, context);
  const source =
    typeof result.source === "string"
      ? result.source
      : result.source
        ? Buffer.from(result.source).toString("utf8")
        : "";
  if (!source.includes("import.meta.env")) return result;
  return {
    format: result.format,
    shortCircuit: true,
    source: source.replaceAll("import.meta.env", "globalThis.__kideaseImportMetaEnv"),
  };
}

export async function resolve(specifier, context, nextResolve) {
  if (specifier.startsWith("@/")) {
    const bare = specifier.slice(2);
    const withExt = /\.[a-z0-9]+$/i.test(bare) ? bare : `${bare}.ts`;
    const url = new URL(`../src/${withExt}`, import.meta.url);
    return nextResolve(url.href, context);
  }
  return nextResolve(specifier, context);
}
