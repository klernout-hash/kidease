/**
 * React.lazy for a named export that never hands React an undefined module
 * (KIDEASE-1). See src/lib/lazy-load.ts.
 */
import { lazy, type ComponentType } from "react";
import { loadExport, type Loader } from "./lazy-load.ts";

export { ChunkLoadError, loadExport } from "./lazy-load.ts";

/** `lazy()` for a named export, with one retry and a stale-chunk reload. */
export function lazyNamed<M extends object, K extends keyof M & string>(loader: Loader<M>, name: K): M[K] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any -- React.lazy needs ComponentType<any>; the result is cast back to the real export type.
  return lazy(async () => ({ default: (await loadExport(loader, name)) as unknown as ComponentType<any> })) as unknown as M[K];
}
