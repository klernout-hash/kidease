/**
 * Regression tests for the six unresolved production Sentry issues
 * (kidease.sentry.io, 14 days to 30 Nov 2026): KIDEASE-1, -5, -6, -7, -8, -9.
 * Node only: no browser, no database, no network.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ChunkLoadError, loadExport } from "../src/lib/lazy-load.ts";
import { hasNativeBridge, nativePreferencesStore, pluginMethods, withNativeApp } from "../src/lib/native-plugin.ts";
import {
  LOADER_TIMEOUT_WINDOW_MS,
  isLoaderTimeout,
  retryOnce,
  shouldReportLoaderTimeout,
} from "../src/lib/loader-settle.ts";
import { applyRememberedRole } from "../src/lib/auth/remembered-role.ts";
import { isUnauthorizedError } from "../src/lib/auth/unauthorized.ts";
import { SENTRY_IGNORE_ERRORS } from "../src/lib/sentry-shared.ts";
import { applyProfileRole } from "../src/lib/profile-role-write.ts";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

// ---------- KIDEASE-1: React.lazy got an undefined module ----------

test("KIDEASE-1: a lazy import that resolves undefined is retried, never handed to React", async () => {
  let calls = 0;
  let reloads = 0;
  const value = await loadExport(async () => (++calls === 1 ? undefined : { Panel: "ok" }), "Panel", { reload: () => reloads++ });
  assert.equal(value, "ok");
  assert.equal(calls, 2);
  assert.equal(reloads, 0);
});

test("KIDEASE-1: still missing after the retry asks for one reload and rejects with ChunkLoadError", async () => {
  let reloads = 0;
  await assert.rejects(
    loadExport(async () => undefined, "Panel", { reload: () => reloads++ }),
    (error) => error instanceof ChunkLoadError && error.name === "ChunkLoadError",
  );
  assert.equal(reloads, 1);
  await assert.rejects(
    loadExport(async () => ({ Other: 1 }), "Panel", { reload: () => reloads++ }),
    (error) => error.name === "ChunkLoadError" && /missing export Panel/.test(error.message),
  );
  await assert.rejects(
    loadExport(() => Promise.reject(new TypeError("Failed to fetch dynamically imported module")), "Panel", { reload: () => reloads++ }),
    (error) => error.name === "ChunkLoadError",
  );
  assert.equal(reloads, 3);
});

test("KIDEASE-1: root and listing-page lazy components use lazyNamed; asset-recover stops cancelling after its reload", () => {
  for (const file of ["src/routes/__root.tsx", "src/components/help-launcher-shell.tsx", "src/components/smart-match.tsx", "src/components/parent-shortlist.tsx"]) {
    const body = read(file);
    assert.match(body, /lazyNamed\(\(\) => import\(/, file);
    assert.doesNotMatch(body, /(?<![\w.])lazy\(/, file);
  }
  const recover = read("public/asset-recover.js");
  const handler = recover.slice(recover.indexOf('"vite:preloadError"'));
  assert.ok(handler.indexOf("if (flagged()) return;") > -1, "flagged guard");
  assert.ok(handler.indexOf("if (flagged()) return;") < handler.lastIndexOf("event.preventDefault()"), "guard before preventDefault");
});

// ---------- KIDEASE-9: "Preferences.then()" is not implemented on ios ----------

/** Like a Capacitor registerPlugin proxy: every property is a method, `then` included. */
function thenTrappedPlugin(calls) {
  return new Proxy(
    {},
    {
      get(_target, prop) {
        if (prop === "then") {
          calls.push("then");
          return () => {
            throw new Error('"Preferences.then()" is not implemented on ios');
          };
        }
        return async (options) => {
          calls.push(String(prop));
          return { value: options?.key === "k" ? "v" : null };
        };
      },
    },
  );
}

test("KIDEASE-9: plugin methods wrapped in a plain object can be returned from async code and awaited", async () => {
  const calls = [];
  const plugin = thenTrappedPlugin(calls);
  const store = await (async () => pluginMethods(plugin, ["get", "set"]))();
  assert.equal(calls.includes("then"), false);
  assert.deepEqual(await store.get({ key: "k" }), { value: "v" });
  await store.set({ key: "k", value: "x" });
  assert.deepEqual(calls, ["get", "set"]);
  // The old pattern: returning the proxy itself makes the promise call plugin.then.
  const old = (async () => plugin)();
  await old.catch(() => undefined);
  assert.ok(calls.includes("then"));
});

test("KIDEASE-9: the consent banner never returns the Preferences plugin from an async function", async () => {
  assert.equal(await nativePreferencesStore(), null);
  const banner = read("src/components/cookie-consent-banner.tsx");
  assert.match(banner, /nativePreferencesStore/);
  assert.doesNotMatch(banner, /return Preferences;/);
  for (const file of ["src/lib/offline-shortlist.ts", "src/lib/push-client.ts", "src/lib/store-review.ts", "src/lib/persistent-session-client.ts", "src/components/push-explain.tsx"]) {
    assert.doesNotMatch(read(file), /return (Preferences|App|Geolocation|Browser|Share|Haptics);/, file);
  }
});

// ---------- KIDEASE-6: "App" plugin is not implemented on web ----------

test("KIDEASE-6: the KidEase user agent alone is not a native bridge", async () => {
  assert.equal(hasNativeBridge(undefined), false);
  assert.equal(hasNativeBridge({ navigator: { userAgent: "KidEaseNative/1.0" } }), false);
  assert.equal(hasNativeBridge({ Capacitor: { isNativePlatform: () => false } }), false);
  assert.equal(hasNativeBridge({ Capacitor: { isNativePlatform: () => true } }), true);
  assert.equal(hasNativeBridge({ Capacitor: { isNativePlatform: () => { throw new Error("x"); } } }), false);
  let ran = false;
  assert.equal(await withNativeApp(() => { ran = true; return 1; }), null);
  assert.equal(ran, false);
});

test("KIDEASE-6: every App plugin call needs the bridge and cannot reject unhandled", () => {
  const boot = read("src/components/native-boot.tsx");
  assert.doesNotMatch(boot, /import\("@capacitor\/app"\)/);
  assert.match(boot, /withNativeApp\(\(App\) => App\.exitApp\(\)\)/);
  assert.ok((boot.match(/hasNativeBridge\(\)/g) ?? []).length >= 3);
  assert.match(read("src/components/time-zone-boot.tsx"), /isNative\(\) && hasNativeBridge\(\)/);
  assert.match(read("src/lib/persistent-session-client.ts"), /!hasNativeBridge\(\)/);
  assert.match(read("src/lib/android-back.ts"), /!hasNativeBridge\(\)/);
});

// ---------- KIDEASE-8: search-timeout ----------

test("KIDEASE-8: one search timeout is not a Sentry error; a repeat within 10 minutes is", () => {
  const log = new Map();
  const t0 = 1_000_000;
  assert.equal(shouldReportLoaderTimeout("search", t0, log), false);
  assert.equal(shouldReportLoaderTimeout("search", t0 + 60_000, log), true);
  const fresh = new Map();
  assert.equal(shouldReportLoaderTimeout("search", t0, fresh), false);
  assert.equal(shouldReportLoaderTimeout("search", t0 + LOADER_TIMEOUT_WINDOW_MS + 1, fresh), false);
  assert.equal(isLoaderTimeout(new Error("search-timeout"), "timeout"), true);
  assert.equal(isLoaderTimeout(Object.assign(new Error("aborted"), { name: "AbortError" }), "error"), true);
  assert.equal(isLoaderTimeout(new Error("boom"), "error"), false);
});

test("KIDEASE-8: search retries once, and not after the page moved on", async () => {
  let n = 0;
  assert.equal(await retryOnce(async () => { if (++n === 1) throw new Error("search-timeout"); return "rows"; }, () => true, 1), "rows");
  assert.equal(n, 2);
  let m = 0;
  await assert.rejects(retryOnce(async () => { m += 1; throw new Error("x"); }, () => false, 1));
  assert.equal(m, 1);
  let k = 0;
  await assert.rejects(retryOnce(async () => { k += 1; throw new Error("y"); }, () => true, 1));
  assert.equal(k, 2);
  assert.match(read("src/routes/search.tsx"), /void retryOnce\(\s*\(\) => searchDaycarePage\(/);
});

// ---------- KIDEASE-7: "Unauthorized" unhandled on /login ----------

test("KIDEASE-7: a 401 while saving the remembered role resolves and keeps the role", async () => {
  let forgot = 0;
  const unauthorized = Object.assign(new Error("Unauthorized"), { name: "UnauthorizedError" });
  assert.equal(await applyRememberedRole(() => Promise.reject(unauthorized), () => forgot++), "signed-out");
  assert.equal(forgot, 0);
  assert.equal(await applyRememberedRole(() => Promise.reject(new Error("db down")), () => forgot++), "failed");
  assert.equal(await applyRememberedRole(() => Promise.resolve({ role: "parent" }), () => forgot++), "saved");
  assert.equal(forgot, 2);
  assert.equal(isUnauthorizedError(new Error("Unauthorized")), true);
  assert.equal(isUnauthorizedError({ status: 401 }), true);
  assert.equal(isUnauthorizedError(new Error("Not found")), false);
  const boot = read("src/components/role-boot.tsx");
  assert.match(boot, /applyRememberedRole\(/);
  assert.doesNotMatch(boot, /setRole\(\{ data: role \}\)\.finally/);
});

test("KIDEASE-7: an expected Unauthorized that still escapes is not a Sentry issue", () => {
  const ignored = (message) => SENTRY_IGNORE_ERRORS.some((pattern) => pattern.test(message));
  assert.equal(ignored("Unauthorized"), true);
  assert.equal(ignored("Error: Unauthorized"), true);
  assert.equal(ignored("UnauthorizedError: Unauthorized"), true);
  assert.equal(ignored("Unauthorized access to admin table broke"), false);
});

// ---------- KIDEASE-5: duplicate key profiles_pkey on first sign-in ----------

/** In-memory profiles table with an atomic INSERT … ON CONFLICT DO NOTHING. */
function memoryProfiles({ barrier } = {}) {
  const rows = new Map();
  let waiting = 0;
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  return {
    rows,
    store: {
      async read(userId) {
        const row = rows.get(userId) ?? null;
        // Hold both first reads until both requests have read "no row".
        if (barrier && !row) {
          waiting += 1;
          if (waiting >= barrier) release();
          await gate;
        }
        return row ? { ...row } : null;
      },
      async insertIfAbsent(userId, role) {
        if (rows.has(userId)) return false;
        rows.set(userId, { role, created_at: new Date().toISOString() });
        return true;
      },
      async update(userId, role) {
        const row = rows.get(userId);
        if (row) row.role = role;
      },
    },
  };
}

test("KIDEASE-5: two first-sign-in role saves at once both succeed with one profile row", async () => {
  const db = memoryProfiles({ barrier: 2 });
  const results = await Promise.all([
    applyProfileRole(db.store, "u1", "provider"),
    applyProfileRole(db.store, "u1", "provider"),
  ]);
  assert.equal(db.rows.size, 1);
  assert.equal(db.rows.get("u1").role, "provider");
  for (const result of results) assert.equal(result.role, "provider");
  assert.equal(results.filter((r) => r.previous === null).length, 1);
});

test("KIDEASE-5: the role writer uses ON CONFLICT, never a bare insert", () => {
  const roles = read("src/lib/server/roles.ts");
  const fn = roles.slice(roles.indexOf("export async function writeProfileRole"), roles.indexOf("export const getMyDesks"));
  assert.match(fn, /applyProfileRole\(/);
  assert.match(fn, /insert into profiles \(user_id, role\) values \(\$\{id\}, \$\{role\}\)\s*on conflict \(user_id\) do nothing/);
  assert.doesNotMatch(fn, /insert into profiles \(user_id, role\) values \([^)]*\)`/);
});

test("read-only (view-as) never writes", async () => {
  const db = memoryProfiles();
  assert.deepEqual(await applyProfileRole(db.store, "u2", "parent", { readOnly: true }), { role: "parent", previous: null });
  assert.equal(db.rows.size, 0);
});
