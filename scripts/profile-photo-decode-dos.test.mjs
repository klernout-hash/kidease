/**
 * Security spec for profile-photo polish.
 * These assertions describe the safe outcome. They fail while an anonymous
 * caller can still force a full-size decode, and while a missing visitor IP
 * skips the rate limit for that action.
 *
 * Sharp 0.35.5 defaults limitInputPixels to 0x3fff ** 2 (268_402_689).
 * A safe ceiling stays far under that. 4_000_000 pixels is enough for the
 * photos the browser already shrinks (profile 480px, listing 1600px) and
 * small enough that one decode cannot fill a shared server instance.
 */
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync, statSync } from "node:fs";
import { registerHooks, stripTypeScriptTypes } from "node:module";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";
import { deflateSync, crc32 } from "node:zlib";
import sharp from "sharp";

const root = fileURLToPath(new URL("..", import.meta.url));
const prefix = "profile-photo-dos:";
const envObj = "({SSR:true,PROD:false,DEV:true,MODE:'test'})";

delete process.env.DATABASE_URL;
process.env.VERCEL = "1";

const MAX_DECODE_PIXELS = 4_000_000;
const MAX_GROWTH_BYTES = 16 * 1024 * 1024;
const POLISH_FN_ID = createHash("sha256")
  .update("src/lib/server/profile-photo.ts--polishProfilePhoto_createServerFn_handler")
  .digest("hex");
const OTHER_FN_ID = createHash("sha256")
  .update("src/lib/server/daycares.ts--searchDaycares_createServerFn_handler")
  .digest("hex");

function sourceFile(specifier, parentURL) {
  const parent = parentURL || "";
  const inSrc = parent.includes("/src/");
  if (!specifier.startsWith("@/") && !inSrc) return null;
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".")) file = fileURLToPath(new URL(specifier, parentURL));
  else return null;
  for (const candidate of [`${file}.ts`, `${file}.tsx`, `${file}.mjs`, file]) {
    if (existsSync(candidate) && statSync(candidate).isFile()) return candidate;
  }
  return null;
}

registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start-internal") {
      return nextResolve("@tanstack/react-start", {
        ...context,
        parentURL: pathToFileURL(join(root, "package.json")).href,
      });
    }
    if (specifier === "@tanstack/react-start") {
      return { url: `${prefix}serverFn`, shortCircuit: true };
    }
    const file = sourceFile(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    return { url: pathToFileURL(file).href, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (url === `${prefix}serverFn`) {
      return {
        format: "module",
        shortCircuit: true,
        source: `
          export { createMiddleware, createStart } from "@tanstack/react-start-internal";
          export function createServerFn() {
            let validate = (value) => value;
            const middlewares = [];
            const builder = {
              middleware(list) { middlewares.push(...(list || [])); return builder; },
              validator(fn) { validate = fn; return builder; },
              handler(fn) {
                return async (opts = {}) => {
                  let context = { ...(opts.context || {}) };
                  let data = opts.data;
                  let index = 0;
                  const run = async () => {
                    if (index >= middlewares.length) return fn({ context, data: validate(data) });
                    const mw = middlewares[index++];
                    const server = mw && mw.options && mw.options.server;
                    if (typeof server !== "function") return run();
                    return server({
                      context,
                      data,
                      next: async (extra = {}) => {
                        if (extra && extra.context) context = { ...context, ...extra.context };
                        if (extra && Object.prototype.hasOwnProperty.call(extra, "data")) data = extra.data;
                        return run();
                      },
                    });
                  };
                  return run();
                };
              },
            };
            return builder;
          }
        `,
      };
    }
    if (!url.startsWith("file:") || !url.includes("/src/") || !/\.(ts|tsx)$/.test(url))
      return nextLoad(url, context);
    let source = readFileSync(fileURLToPath(url), "utf8");
    if (source.includes("import.meta.env")) source = source.replaceAll("import.meta.env", envObj);
    source = stripTypeScriptTypes(source, { sourceUrl: url });
    return { format: "module", source, shortCircuit: true };
  },
});

const {
  ListingPhotoPolishError,
  polishListingPhotoDataUrl,
  polishStoredPhotoList,
  prepareListingUploadPhoto,
} = await import("../src/lib/server/polish-listing-photo.ts");
const { polishProfilePhoto } = await import("../src/lib/server/profile-photo.ts");
const { startInstance } = await import("../src/start.ts");
const { resetServerFnBudget, SERVER_FN_NAME_BURST } =
  await import("../src/lib/server-fn-throttle.ts");
await import("@tanstack/react-start/server");

function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body) >>> 0);
  return Buffer.concat([len, body, crc]);
}

/** Solid RGB PNG. Compressed size stays tiny while the header names width and height. */
function solidPng(width, height) {
  const row = Buffer.alloc(1 + width * 3);
  const raw = Buffer.alloc(row.length * height);
  for (let y = 0; y < height; y += 1) row.copy(raw, y * row.length);
  const idat = deflateSync(raw, { level: 9 });
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8;
  ihdr[9] = 2;
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk("IHDR", ihdr),
    chunk("IDAT", idat),
    chunk("IEND", Buffer.alloc(0)),
  ]);
}

function dataUrl(bytes, mime = "image/png") {
  return `data:${mime};base64,${bytes.toString("base64")}`;
}

function residentPeakBytes() {
  try {
    const status = readFileSync("/proc/self/status", "utf8");
    const hwm = status.match(/^VmHWM:\s+(\d+)\s+kB/m);
    if (hwm) return Number(hwm[1]) * 1024;
  } catch {
    /* non-Linux runners fall back to the current rss */
  }
  return process.memoryUsage().rss;
}

async function withGrowth(work) {
  const before = residentPeakBytes();
  let peak = before;
  const timer = setInterval(() => {
    const now = residentPeakBytes();
    if (now > peak) peak = now;
  }, 1);
  try {
    const value = await work();
    return { value, growth: Math.max(0, peak - before) };
  } catch (error) {
    const now = residentPeakBytes();
    if (now > peak) peak = now;
    return { error, growth: Math.max(0, peak - before) };
  } finally {
    clearInterval(timer);
  }
}

function assertNoFullDecode(outcome, label) {
  assert.ok(
    outcome.growth < MAX_GROWTH_BYTES,
    `${label} allocated a full bitmap (${outcome.growth} bytes) before refusing`,
  );
  if (outcome.error) {
    assert.equal(outcome.error instanceof ListingPhotoPolishError, true, outcome.error.message);
    return;
  }
  const value = outcome.value;
  if (typeof value === "string") {
    assert.equal(value.startsWith("data:image/jpeg"), false);
    return;
  }
  assert.equal(value?.polished, false);
  assert.notEqual(value?.reason, "enhanced");
}

const bombEdge = 8000;
const bombPng = solidPng(bombEdge, bombEdge);
const bombUrl = dataUrl(bombPng);
assert.ok(bombPng.byteLength < 8 * 1024 * 1024);
assert.ok(bombUrl.length < 2_500_000);
assert.ok(bombEdge * bombEdge > MAX_DECODE_PIXELS);

test("a normal photo still polishes", async () => {
  const jpeg = await sharp({
    create: { width: 640, height: 480, channels: 3, background: { r: 40, g: 90, b: 160 } },
  })
    .jpeg()
    .toBuffer();
  const result = await polishListingPhotoDataUrl(dataUrl(jpeg, "image/jpeg"), { env: {} });
  assert.equal(result.polished, true);
  assert.equal(result.dataUrl.startsWith("data:image/jpeg;base64,"), true);
});

test("oversized pixels are rejected before a full bitmap is built", async () => {
  const direct = await withGrowth(() => polishListingPhotoDataUrl(bombUrl, { env: {} }));
  assertNoFullDecode(direct, "polishListingPhotoDataUrl");

  const prepared = await withGrowth(() => prepareListingUploadPhoto(bombUrl, { env: {} }));
  assertNoFullDecode(prepared, "prepareListingUploadPhoto");

  const stored = await withGrowth(() => polishStoredPhotoList(bombUrl, { env: {} }));
  assertNoFullDecode(stored, "polishStoredPhotoList");
});

test("anonymous profile polish does not decode", async () => {
  const storage = globalThis[Symbol.for("tanstack-start:event-storage")];
  assert.ok(storage, "request storage");
  const request = new Request("https://www.kidease.ca/_serverFn/" + POLISH_FN_ID, {
    method: "POST",
    headers: { "x-tsr-serverfn": "true" },
  });
  const small = dataUrl(
    await sharp({
      create: { width: 48, height: 48, channels: 3, background: { r: 20, g: 120, b: 80 } },
    })
      .png()
      .toBuffer(),
  );
  const anonymous = await storage.run({ request }, () =>
    withGrowth(() => polishProfilePhoto({ data: { dataUrl: small } })),
  );
  if (anonymous.error) {
    assert.equal(anonymous.growth < MAX_GROWTH_BYTES, true);
  } else {
    assert.ok(anonymous.value?.dataUrl === small, "anonymous polish re-encoded the photo");
    assert.equal(anonymous.growth < MAX_GROWTH_BYTES, true);
  }

  const bomb = await storage.run({ request }, () =>
    withGrowth(() => polishProfilePhoto({ data: { dataUrl: bombUrl } })),
  );
  if (bomb.error) {
    assert.ok(bomb.growth < MAX_GROWTH_BYTES, `anonymous bomb allocated ${bomb.growth} bytes`);
  } else {
    assert.ok(bomb.value?.dataUrl === bombUrl, "anonymous polish decoded the oversized photo");
    assert.ok(bomb.growth < MAX_GROWTH_BYTES, `anonymous bomb allocated ${bomb.growth} bytes`);
  }
});

async function invokeMiddleware(middleware, id, headers) {
  const request = new Request(`https://www.kidease.ca/_serverFn/${id}`, {
    method: "POST",
    headers: { "x-tsr-serverfn": "true", ...headers },
  });
  let proceeded = false;
  const result = await middleware.options.server({
    request,
    next: async () => {
      proceeded = true;
      return new Response("ok", { status: 200 });
    },
  });
  const status = result instanceof Response ? result.status : 0;
  return { status, proceeded };
}

test("profile polish fails closed when the visitor IP header is missing", async () => {
  const options = await startInstance.getOptions();
  const middlewares = options.requestMiddleware.filter(
    (mw) => typeof mw?.options?.server === "function",
  );
  resetServerFnBudget();
  let throttle = null;
  for (const middleware of middlewares) {
    resetServerFnBudget();
    let blocked = false;
    for (let i = 0; i < SERVER_FN_NAME_BURST + 1; i += 1) {
      const hit = await invokeMiddleware(middleware, POLISH_FN_ID, {
        "cf-connecting-ip": "203.0.113.8",
      });
      if (hit.status === 429) {
        blocked = true;
        break;
      }
    }
    if (blocked) {
      throttle = middleware;
      break;
    }
  }
  assert.ok(throttle, "server function throttle middleware");

  resetServerFnBudget();
  const missing = await invokeMiddleware(throttle, POLISH_FN_ID, {});
  assert.equal(missing.proceeded, false);
  assert.equal(missing.status, 429);

  resetServerFnBudget();
  const other = await invokeMiddleware(throttle, OTHER_FN_ID, {});
  assert.equal(other.proceeded, true);
  assert.equal(other.status, 200);
  resetServerFnBudget();
});
