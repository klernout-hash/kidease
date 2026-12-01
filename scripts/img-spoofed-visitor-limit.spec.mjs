/**
 * Spec for the public /img resizer limit.
 *
 * These tests fail while a caller can vary Cf-Connecting-Ip and still have
 * sharp run past the per-minute cap. They pass once one platform visitor
 * cannot cause more than IMAGE_MAX encodes in the window, and a refused
 * request does not start an encode.
 *
 * The request URL stays on 127.0.0.1 so a missing file cannot be fetched
 * from the public site. Platform address headers stay fixed, which is what
 * the host stamps for one machine. Only Cf-Connecting-Ip changes.
 */
import assert from "node:assert/strict";
import { mock, test } from "node:test";
import realSharp from "sharp";
import { decideRequest } from "./request-guard.mjs";

delete process.env.DATABASE_URL;
delete process.env.R2_PUBLIC_BASE_URL;
delete process.env.VITE_R2_PUBLIC_BASE_URL;
delete process.env.R2_ACCESS_KEY_ID;
delete process.env.R2_SECRET_ACCESS_KEY;
delete process.env.R2_ENDPOINT;
delete process.env.R2_ACCOUNT_ID;
delete process.env.R2_READ_ORIGINALS;

const sharpCalls = { n: 0 };
mock.module("sharp", {
  defaultExport(input, opts) {
    sharpCalls.n += 1;
    return realSharp(input, opts);
  },
});

const { optimizePhoto } = await import("../src/lib/server/optimize-photo.ts");
const { IMAGE_MAX, QC_CONTACT_MAX, QC_CONTACT_WINDOW_MS } =
  await import("../src/lib/public-endpoint-guard.ts");
const { clientAddress, takeDurableLimit } = await import("../src/lib/server/durable-limit.ts");

const REAL_LISTING = "/photos/wpg/1001.jpg";

function hrefOf(input) {
  if (typeof input === "string") return input;
  if (input instanceof URL) return input.href;
  if (input && typeof input.url === "string") return input.url;
  return String(input);
}

const originalFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const href = hrefOf(input);
  if (!href.startsWith("http://127.0.0.1:9/")) {
    throw new Error(`refusing fetch outside the test host: ${href}`);
  }
  return originalFetch(input, init);
};

function imgRequest(src, { platform, cf, browser } = {}) {
  const headers = {
    accept: "image/webp",
    host: "www.kidease.ca",
    "x-forwarded-host": "www.kidease.ca",
    "x-real-ip": platform,
    "x-forwarded-for": platform,
    "x-vercel-forwarded-for": platform,
  };
  if (cf) headers["cf-connecting-ip"] = cf;
  if (browser === "same-origin") {
    headers["sec-fetch-site"] = "same-origin";
    headers.origin = "https://www.kidease.ca";
  }
  if (browser === "cross-site") {
    headers["sec-fetch-site"] = "cross-site";
    headers.origin = "https://evil.example";
  }
  return new Request(`http://127.0.0.1:9/img?src=${encodeURIComponent(src)}&w=480`, { headers });
}

async function pool(count, limit, fn) {
  const out = new Array(count);
  let next = 0;
  async function worker() {
    while (next < count) {
      const i = next;
      next += 1;
      out[i] = await fn(i);
    }
  }
  const workers = Math.min(limit, count);
  await Promise.all(Array.from({ length: workers }, () => worker()));
  return out;
}

test("one platform visitor cannot run the listing resizer past the cap by changing Cf-Connecting-Ip", async () => {
  assert.equal(
    decideRequest({ host: "kidease-git.vercel.app", pathname: "/img", method: "GET" }).action,
    "next",
  );

  const stablePlatform = "198.51.100.20";
  const beforeCap = sharpCalls.n;
  const capped = await pool(IMAGE_MAX + 1, 4, (i) =>
    optimizePhoto(
      imgRequest(`/photos/wpg/cap-${i}.jpg`, {
        platform: stablePlatform,
        cf: stablePlatform,
        browser: "same-origin",
      }),
    ),
  );
  const capStatuses = await Promise.all(
    capped.map(async (res) => ({ status: res.status, type: res.headers.get("content-type") })),
  );
  assert.equal(capStatuses.filter((row) => row.status === 200).length, IMAGE_MAX);
  assert.equal(capStatuses[IMAGE_MAX].status, 429);
  assert.equal(sharpCalls.n - beforeCap, IMAGE_MAX);
  assert.notEqual(capStatuses[IMAGE_MAX].type, "image/webp");

  const problems = [];
  async function burst(label, platform, browser, cfBase, realSrc) {
    const before = sharpCalls.n;
    const responses = await pool(IMAGE_MAX + 1, 4, (i) => {
      const src =
        i === IMAGE_MAX ? realSrc : `/photos/wpg/spoof-${platform.split(".").pop()}-${i}.jpg`;
      return optimizePhoto(
        imgRequest(src, {
          platform,
          cf: `192.0.2.${cfBase + i}`,
          browser,
        }),
      );
    });
    const rows = await Promise.all(
      responses.map(async (res) => ({
        status: res.status,
        type: res.headers.get("content-type") || "",
        bytes: (await res.arrayBuffer()).byteLength,
      })),
    );
    const encoded = rows.filter((row) => row.status === 200);
    const sharpDelta = sharpCalls.n - before;
    if (encoded.length > IMAGE_MAX) problems.push(`${label}: ${encoded.length} encodes`);
    if (sharpDelta > IMAGE_MAX) problems.push(`${label}: sharp ran ${sharpDelta} times`);
    const refused = rows.filter((row) => row.status !== 200);
    if (refused.length < 1) problems.push(`${label}: nothing was refused`);
    for (const row of refused) {
      if (row.status !== 429 && row.status !== 403)
        problems.push(`${label}: refused with ${row.status}`);
      if (row.type.includes("image/")) problems.push(`${label}: refused response was an image`);
      if (row.bytes >= 64) problems.push(`${label}: refused response had a body`);
    }
    const real = rows[IMAGE_MAX];
    if (real.status === 200 || real.type.includes("image/")) {
      problems.push(`${label}: real listing photo was encoded after the cap`);
    }
  }

  await burst("no browser headers", "198.51.100.21", undefined, 1, REAL_LISTING);
  await burst("spoofed same-origin", "198.51.100.22", "same-origin", 130, "/photos/wpg/1002.jpg");

  const crossBefore = sharpCalls.n;
  const cross = await optimizePhoto(
    imgRequest("/photos/wpg/cross-site.jpg", {
      platform: "198.51.100.23",
      cf: "192.0.2.250",
      browser: "cross-site",
    }),
  );
  if (cross.status !== 403) problems.push(`cross-site status ${cross.status}`);
  if (sharpCalls.n !== crossBefore) problems.push("cross-site request started sharp");

  const keyed = clientAddress(
    new Headers({
      "cf-connecting-ip": "192.0.2.9",
      "x-real-ip": "198.51.100.10",
      "x-forwarded-for": "203.0.113.8, 198.51.100.10",
      "x-vercel-forwarded-for": "198.51.100.10",
    }),
  );
  if (keyed !== "198.51.100.10") problems.push(`clientAddress used ${keyed}`);

  let reveals = 0;
  for (let i = 0; i < QC_CONTACT_MAX + 1; i += 1) {
    const headers = new Headers({
      "cf-connecting-ip": `192.0.2.${i + 1}`,
      "x-real-ip": "198.51.100.30",
      "x-forwarded-for": "198.51.100.30",
      "x-vercel-forwarded-for": "198.51.100.30",
    });
    const allowed = await takeDurableLimit(
      `qc-contact:${clientAddress(headers)}`,
      QC_CONTACT_MAX,
      QC_CONTACT_WINDOW_MS,
    );
    if (allowed) reveals += 1;
  }
  if (reveals > QC_CONTACT_MAX) problems.push(`qc contact allowed ${reveals}`);
  assert.deepEqual(problems, []);
});
