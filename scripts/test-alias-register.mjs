import { register } from "node:module";

// Vite defines `import.meta.env`. Node's type stripper does not. Tests that
// load server modules need the same object, with SSR off so PGLite does not boot.
globalThis.__kideaseImportMetaEnv = { SSR: false };

register("./test-alias-hook.mjs", import.meta.url);
