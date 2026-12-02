/**
 * Shared loopback harness for the flow e2e scripts (payments, first-run,
 * offline) and the performance budget check.
 *
 * Starts `vite preview` from the CI build on 127.0.0.1 with PGLite and the
 * E2E role fixture, plus whatever extra env a script needs. Refuses any
 * non-loopback base URL. Never call these scripts against a Vercel host.
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const root = join(dirname(fileURLToPath(import.meta.url)), "..");
export const PREVIEW_ORIGIN = "http://127.0.0.1:8081";

export function assertLoopback(base) {
  const url = new URL(base);
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") {
    throw new Error(`Refusing non-loopback host ${url.hostname}`);
  }
}

function stagePgliteArtifacts() {
  const dest = join(root, ".vercel/output/functions/__server.func");
  const srcDir = join(root, "node_modules/@electric-sql/pglite/dist");
  if (!existsSync(dest)) return;
  for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
    if (existsSync(join(srcDir, name))) copyFileSync(join(srcDir, name), join(dest, name));
  }
}

async function waitFor(base, ms = 120000) {
  const deadline = Date.now() + ms;
  let last = "";
  while (Date.now() < deadline) {
    try {
      const res = await fetch(`${base}/`, { redirect: "manual" });
      if (res.status < 500) return;
      last = `status ${res.status}`;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`preview not ready at ${base}: ${last}`);
}

/**
 * Start the preview (or reuse FLOWS_BASE when it is a loopback URL that answers).
 * @param {Record<string, string>} extraEnv
 */
export async function startLoopbackPreview(extraEnv = {}) {
  const existing = String(process.env.FLOWS_BASE || "").trim();
  if (existing) {
    assertLoopback(existing);
    await waitFor(existing, 15000);
    return { base: existing.replace(/\/$/, ""), stop: async () => undefined };
  }
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.VERCEL;
  stagePgliteArtifacts();
  Object.assign(env, {
    E2E_ROLE_FIXTURE: "1",
    BETTER_AUTH_SECRET: "loopback-e2e-not-a-production-secret",
    APP_ORIGIN: PREVIEW_ORIGIN,
    ...extraEnv,
  });
  const child = spawn("npm", ["run", "preview"], { cwd: root, stdio: ["ignore", "pipe", "pipe"], env, detached: true });
  const logs = [];
  const keep = (buf) => {
    const line = buf.toString();
    logs.push(line);
    if (logs.length > 400) logs.shift();
    if (process.env.FLOWS_VERBOSE === "1") process.stdout.write(line);
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  try {
    await waitFor(PREVIEW_ORIGIN);
  } catch (err) {
    console.log(logs.join("").slice(-4000));
    throw err;
  }
  return {
    base: PREVIEW_ORIGIN,
    logs,
    stop: async () => {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        /* gone */
      }
      await new Promise((r) => setTimeout(r, 800));
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        /* gone */
      }
    },
  };
}

/** POST /api/e2e-seed on the loopback preview, as this browser context. */
export async function seed(context, base, body) {
  assertLoopback(base);
  let last = "";
  for (let attempt = 0; attempt < 3; attempt += 1) {
    try {
      const res = await context.request.post(`${base}/api/e2e-seed`, {
        headers: { Origin: base, "content-type": "application/json" },
        data: body,
        timeout: 60000,
      });
      if (res.ok()) return res.json().catch(() => ({}));
      last = `status ${res.status()} ${(await res.text()).slice(0, 200)}`;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
  throw new Error(`seed ${JSON.stringify(body)} failed: ${last}`);
}

/** A visitor who already answered the cookie question (essential only), so the bar never covers a button. */
export async function quietConsent(context) {
  await context.addInitScript(() => {
    try {
      window.localStorage.setItem("kidease-analytics-consent", "denied");
    } catch {
      /* blocked */
    }
  });
}

export async function shot(page, name) {
  const dir = join(root, "artifacts/flows");
  mkdirSync(dir, { recursive: true });
  await page.screenshot({ path: join(dir, `${name}.png`), fullPage: false }).catch(() => undefined);
}

export async function dismissCookies(page) {
  const banner = page.locator("[data-ke=cookie-consent]");
  if (await banner.count().catch(() => 0)) {
    await banner.locator("[data-ke=cookie-essential]").click({ timeout: 3000 }).catch(() => undefined);
  }
}

/** Wait until React has hydrated this element (a click before that does nothing). */
export async function waitHydrated(locator, timeout = 25000) {
  await locator.first().waitFor({ timeout });
  await locator
    .first()
    .evaluate(
      (node) =>
        new Promise((resolve) => {
          const start = Date.now();
          const tick = () => {
            if (Object.keys(node).some((key) => key.startsWith("__react")) || Date.now() - start > 20000) resolve(true);
            else setTimeout(tick, 100);
          };
          tick();
        }),
    )
    .catch(() => undefined);
}

/** Tap like a person; if something covers the button, log what and fall back to a DOM click. */
export async function tap(locator, label) {
  try {
    await locator.first().click({ timeout: 5000 });
  } catch (err) {
    const why = String(err instanceof Error ? err.message : err)
      .split("\n")
      .filter((line) => /intercepts|not visible|disabled|outside/i.test(line))
      .slice(0, 2)
      .join(" ");
    console.log(`[tap] ${label}: real tap failed (${why || "timeout"}); DOM click`);
    await locator.first().evaluate((el) => el.click()).catch(() => undefined);
  }
}

/** Print the preview's last server lines when a run failed (test placeholders only, no real secrets). */
export function dumpPreviewLogs(preview, failed) {
  if (!failed || !preview?.logs?.length) return;
  const lines = preview.logs.join("").split("\n").filter((line) => /kidease|error|Error|warn/i.test(line));
  console.log(`\n--- preview server log (last ${Math.min(80, lines.length)} matching lines) ---\n${lines.slice(-80).join("\n")}`);
}

/** Wait until the page body text matches. Returns the text either way. */
export async function waitForText(page, pattern, timeout = 20000) {
  const source = pattern instanceof RegExp ? pattern.source : String(pattern).replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const flags = pattern instanceof RegExp ? pattern.flags : "";
  const ok = await page
    .waitForFunction(
      ([s, f]) => new RegExp(s, f).test(document.body?.innerText || ""),
      [source, flags],
      { timeout },
    )
    .then(() => true)
    .catch(() => false);
  const text = await page.locator("body").innerText().catch(() => "");
  return { ok, text };
}

/** PASS/FAIL recorder with a JSON report under artifacts/flows/. */
export function reporter(name) {
  const results = [];
  const outDir = join(root, "artifacts/flows");
  mkdirSync(outDir, { recursive: true });
  return {
    outDir,
    results,
    check(label, ok, detail = "") {
      results.push({ label, ok: Boolean(ok), detail: String(detail || "").slice(0, 1200) });
      console.log(`${ok ? "PASS" : "FAIL"} ${label}${detail ? ` — ${String(detail).slice(0, 900).replace(/\s+/g, " ")}` : ""}`);
      return Boolean(ok);
    },
    finish() {
      writeFileSync(join(outDir, `${name}.json`), `${JSON.stringify(results, null, 2)}\n`);
      const failed = results.filter((row) => !row.ok);
      console.log(`\n${name}: ${results.length - failed.length}/${results.length} passed`);
      if (failed.length) process.exitCode = 1;
      return failed.length;
    },
  };
}

/** Browser stubs for Stripe.js and Connect.js: nothing loads from stripe.com. */
export const STRIPE_JS_STUB = `
(() => {
  window.__stripeDouble = { confirmedSetups: 0, nextActions: 0, mounted: 0 };
  window.Stripe = function () {
    return {
      elements: function () {
        return {
          create: function () {
            return {
              mount: function (el) { el.innerHTML = '<div data-ke="stripe-double-element">Card ···· 4242</div>'; window.__stripeDouble.mounted += 1; },
              unmount: function () {},
            };
          },
          submit: function () { return Promise.resolve({}); },
        };
      },
      confirmSetup: function () {
        window.__stripeDouble.confirmedSetups += 1;
        return Promise.resolve({ setupIntent: { status: 'succeeded', payment_method: 'pm_double_pending' } });
      },
      confirmPayment: function () { return Promise.resolve({}); },
      handleNextAction: function () {
        window.__stripeDouble.nextActions += 1;
        return Promise.resolve({ paymentIntent: { status: 'succeeded' } });
      },
    };
  };
})();`;

export const CONNECT_JS_STUB = `
(() => {
  window.__connectDouble = { secrets: [] };
  window.StripeConnect = {
    init: function (opts) {
      Promise.resolve(opts.fetchClientSecret()).then(function (s) { window.__connectDouble.secrets.push(String(s || '').slice(0, 5)); });
      return {
        create: function (name) {
          var el = document.createElement('div');
          el.setAttribute('data-ke', 'connect-double-' + name);
          el.textContent = 'Stripe ' + name;
          return el;
        },
      };
    },
  };
})();`;

/** Route stripe.com scripts to the stubs and block every other stripe.com request. */
export async function stubStripeInBrowser(context) {
  const blocked = [];
  await context.route(/^https:\/\/([a-z0-9-]+\.)*stripe\.(com|network)\//i, async (route) => {
    const url = route.request().url();
    if (url.startsWith("https://js.stripe.com/v3")) {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: STRIPE_JS_STUB });
      return;
    }
    if (url.startsWith("https://connect-js.stripe.com/")) {
      await route.fulfill({ status: 200, contentType: "application/javascript", body: CONNECT_JS_STUB });
      return;
    }
    blocked.push(url.slice(0, 120));
    await route.abort();
  });
  return blocked;
}
