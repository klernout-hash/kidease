/**
 * Module loading for lazyNamed (src/lib/lazy-retry.ts). Pure, no React, so
 * scripts/lazy-retry.test.mjs can load it in Node.
 *
 * React.lazy that never hands React an undefined module (KIDEASE-1:
 * `undefined is not an object (evaluating 'e._result.default')` on /daycare/<slug>).
 *
 * After a deploy, an old page can ask for a chunk that is gone. Vite then fires
 * `vite:preloadError`; public/asset-recover.js cancels it to reload the page, and
 * the cancelled import resolves to `undefined` instead of throwing. React.lazy
 * then reads `.default` of undefined and crashes before the reload lands.
 *
 * `lazyNamed(() => import("./x"), "X")` retries the import once, then asks for one
 * fresh reload (the same once-per-tab guard as asset-recover.js) and rejects with
 * a ChunkLoadError the route error screen already knows how to handle.
 */
import { reloadStaleAssetOnce } from "./safe-error.ts";
export class ChunkLoadError extends Error {
  constructor(message = "Loading chunk failed: the app was updated") {
    super(message);
    this.name = "ChunkLoadError";
  }
}

export type Loader<M> = () => Promise<M | undefined | null>;

/**
 * Load a module and return its named export, retrying once. Exported for tests;
 * `reload` defaults to the shared once-per-tab reload.
 */
export async function loadExport<M extends object, K extends keyof M & string>(
  loader: Loader<M>,
  name: K,
  options: { retries?: number; reload?: () => unknown } = {},
): Promise<M[K]> {
  const retries = options.retries ?? 1;
  let lastError: unknown = null;
  for (let attempt = 0; attempt <= retries; attempt += 1) {
    try {
      const mod = await loader();
      const value = mod ? (mod as M)[name] : undefined;
      if (value != null) return value as M[K];
      lastError = new ChunkLoadError(`Loading chunk failed: missing export ${name}`);
    } catch (error) {
      lastError = error;
    }
  }
  (options.reload ?? reloadStaleAssetOnce)();
  throw lastError instanceof Error && lastError.name === "ChunkLoadError"
    ? lastError
    : new ChunkLoadError(lastError instanceof Error ? lastError.message : undefined);
}

