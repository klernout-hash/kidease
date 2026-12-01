/**
 * Start `vite preview` of a built checkout on 127.0.0.1:8081 with PGLite and
 * the loopback E2E fixture, for the desk SSR guard and the perf compare.
 * Loopback only. Never point these scripts at a Vercel host.
 */
import { spawn } from "node:child_process";
import { copyFileSync, existsSync } from "node:fs";
import { join, resolve } from "node:path";

export const PREVIEW_ORIGIN = "http://127.0.0.1:8081";

export function assertLoopback(base) {
  const url = new URL(base);
  if (url.hostname !== "127.0.0.1" && url.hostname !== "localhost") throw new Error(`Refusing non-loopback host ${url.hostname}`);
}

function stagePglite(root) {
  const dest = join(root, ".vercel/output/functions/__server.func");
  const src = join(root, "node_modules/@electric-sql/pglite/dist");
  if (!existsSync(dest)) return;
  for (const name of ["pglite.data", "pglite.wasm", "initdb.wasm"]) {
    if (existsSync(join(src, name))) copyFileSync(join(src, name), join(dest, name));
  }
}

async function waitFor(base, ms) {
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

export async function startPreview(rootDir, extraEnv = {}) {
  const root = resolve(rootDir);
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.VERCEL;
  stagePglite(root);
  Object.assign(env, {
    E2E_ROLE_FIXTURE: "1",
    BETTER_AUTH_SECRET: "loopback-e2e-not-a-production-secret",
    APP_ORIGIN: PREVIEW_ORIGIN,
    ...extraEnv,
  });
  const child = spawn("npm", ["run", "preview"], { cwd: root, stdio: ["ignore", "pipe", "pipe"], env, detached: true });
  const logs = [];
  const keep = (buf) => {
    logs.push(buf.toString());
    if (logs.length > 300) logs.shift();
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  try {
    await waitFor(PREVIEW_ORIGIN, 120000);
  } catch (err) {
    console.log(logs.join("").slice(-3000));
    throw err;
  }
  return {
    base: PREVIEW_ORIGIN,
    logs,
    async stop() {
      try {
        process.kill(-child.pid, "SIGTERM");
      } catch {
        /* gone */
      }
      await new Promise((r) => setTimeout(r, 1000));
      try {
        process.kill(-child.pid, "SIGKILL");
      } catch {
        /* gone */
      }
      // Wait for the port to free before another preview starts.
      for (let i = 0; i < 40; i += 1) {
        try {
          await fetch(`${PREVIEW_ORIGIN}/`, { redirect: "manual" });
        } catch {
          return;
        }
        await new Promise((r) => setTimeout(r, 250));
      }
    },
  };
}

/** POST /api/e2e-seed as this browser context (loopback fixture only). */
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
      last = `status ${res.status()}`;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((r) => setTimeout(r, 800 * (attempt + 1)));
  }
  throw new Error(`seed ${JSON.stringify(body)} failed: ${last}`);
}
