/**
 * Spec for the fixture seed gate. These tests fail while a client can open
 * POST /api/e2e-seed by setting Host or X-Forwarded-Host. They pass once that
 * gate ignores both headers and does not sign in or alter the operator mailbox.
 *
 * The dev server is the same route the app ships. The client connects to a
 * non-loopback address on this machine, so a later check of the TCP peer still
 * has to refuse the request.
 */
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import http from "node:http";
import { once } from "node:events";
import { register } from "node:module";
import { describe, test } from "node:test";
import { fileURLToPath } from "node:url";
import { KIDEASE_OPERATOR_EMAIL } from "../src/lib/admin-email.ts";
import {
  E2E_SESSION_COOKIE,
  requestWithAliasedAuthCookies,
  SESSION_TOKEN_COOKIE,
} from "../src/lib/auth/cookies.ts";

await register(new URL("./alias-loader.mjs", import.meta.url), import.meta.url);
const { e2eLoopbackFixtureRequest } = await import("../src/lib/server/e2e-fixture.server.ts");

const BIND = "172.30.0.2";
const PUBLIC_HOST = "www.kidease.ca";
const PLACEHOLDER_PASSWORD = "Placeholder-phrase-9!";
const ROLES = ["admin", "parent", "provider", "staff", "government"];

function cookieNames(setCookie) {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return list.map((line) => String(line).split("=", 1)[0]);
}

function cookieJar(setCookie) {
  const list = Array.isArray(setCookie) ? setCookie : setCookie ? [setCookie] : [];
  return list.map((line) => String(line).split(";")[0]).join("; ");
}

function httpCall({ host, port, method, path, headers, body }) {
  return new Promise((resolve, reject) => {
    const req = http.request(
      {
        host,
        port,
        method,
        path,
        headers: { ...headers, connection: "close" },
      },
      (res) => {
        const chunks = [];
        res.on("data", (chunk) => chunks.push(chunk));
        res.on("end", () => {
          resolve({
            status: res.statusCode,
            cookieNames: cookieNames(res.headers["set-cookie"]),
            jar: cookieJar(res.headers["set-cookie"]),
            body: Buffer.concat(chunks),
          });
        });
      },
    );
    req.setTimeout(120_000, () => req.destroy(new Error("timeout")));
    req.on("error", reject);
    if (body) req.write(body);
    req.end();
  });
}

function verifiedFlag(body) {
  let json;
  try {
    json = JSON.parse(body.toString("utf8"));
  } catch {
    throw new Error("session response was not JSON");
  }
  if (!json?.user || typeof json.user.emailVerified !== "boolean") {
    throw new Error("session response had no emailVerified boolean");
  }
  return json.user.emailVerified;
}

async function peerAddress() {
  const server = http.createServer((req, res) => {
    res.end(req.socket.remoteAddress || "");
  });
  server.listen(0, BIND);
  await once(server, "listening");
  const { port } = server.address();
  try {
    const res = await httpCall({
      host: BIND,
      port,
      method: "GET",
      path: "/",
      headers: { host: PUBLIC_HOST, "x-forwarded-host": "localhost" },
    });
    return res.body.toString("utf8");
  } finally {
    server.close();
  }
}

function startDev(port) {
  const env = { ...process.env };
  delete env.DATABASE_URL;
  delete env.VERCEL;
  delete env.VERCEL_ENV;
  env.E2E_ROLE_FIXTURE = "1";
  env.BETTER_AUTH_SECRET = "placeholder-signing-secret-for-tests";
  const child = spawn(
    process.execPath,
    [
      "node_modules/vite/bin/vite.js",
      "dev",
      "--host",
      BIND,
      "--port",
      String(port),
      "--strictPort",
    ],
    { cwd: fileURLToPath(new URL("..", import.meta.url)), env, stdio: ["ignore", "pipe", "pipe"] },
  );
  let log = "";
  const keep = (chunk) => {
    log += chunk.toString("utf8");
    if (log.length > 8000) log = log.slice(-8000);
  };
  child.stdout.on("data", keep);
  child.stderr.on("data", keep);
  return {
    child,
    log: () => log,
    stop() {
      if (!child.killed) child.kill("SIGTERM");
    },
  };
}

async function waitReady(port, log) {
  const deadline = Date.now() + 120_000;
  let last = "not started";
  while (Date.now() < deadline) {
    try {
      const res = await httpCall({
        host: BIND,
        port,
        method: "GET",
        path: "/api/e2e-seed",
        headers: { host: `${BIND}:${port}` },
      });
      if (res.status) return;
    } catch (err) {
      last = err instanceof Error ? err.message : String(err);
    }
    await new Promise((resolve) => setTimeout(resolve, 400));
  }
  throw new Error(`dev server not ready (${last})\n${log().slice(-1500)}`);
}

function seedCall(port, role, headers) {
  return httpCall({
    host: BIND,
    port,
    method: "POST",
    path: "/api/e2e-seed",
    headers: { "content-type": "application/json", ...headers },
    body: JSON.stringify({ role }),
  });
}

function authCall(port, path, body, jar) {
  return httpCall({
    host: BIND,
    port,
    method: body ? "POST" : "GET",
    path,
    headers: {
      host: `${BIND}:${port}`,
      ...(body ? { "content-type": "application/json" } : {}),
      ...(jar ? { cookie: jar } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
  });
}

describe("e2e seed host gate", { concurrency: false }, () => {
  test("fixture gate ignores a client Host and X-Forwarded-Host", () => {
    const previous = process.env.E2E_ROLE_FIXTURE;
    process.env.E2E_ROLE_FIXTURE = "1";
    try {
      const spoofed = new Request("https://www.kidease.ca/api/e2e-seed", {
        method: "POST",
        headers: { host: PUBLIC_HOST, "x-forwarded-host": "localhost, www.kidease.ca" },
      });
      const hostOnly = new Request("https://www.kidease.ca/api/e2e-seed", {
        method: "POST",
        headers: { host: "127.0.0.1" },
      });
      const aliased = requestWithAliasedAuthCookies(
        new Request("https://www.kidease.ca/api/auth/get-session", {
          headers: {
            host: PUBLIC_HOST,
            "x-forwarded-host": "localhost",
            cookie: `${E2E_SESSION_COOKIE}=placeholder-session-value`,
          },
        }),
      );
      assert.deepEqual(
        {
          forwardedHost: e2eLoopbackFixtureRequest(spoofed),
          hostHeader: e2eLoopbackFixtureRequest(hostOnly),
          sessionCookiePromoted:
            aliased.headers.get("cookie")?.includes(SESSION_TOKEN_COOKIE) === true,
        },
        { forwardedHost: false, hostHeader: false, sessionCookiePromoted: false },
      );
    } finally {
      if (previous == null) delete process.env.E2E_ROLE_FIXTURE;
      else process.env.E2E_ROLE_FIXTURE = previous;
    }
  });

  test("a non-loopback client cannot seed the operator mailbox", { timeout: 180_000 }, async () => {
    const peer = await peerAddress();
    assert.equal(peer, BIND);
    const port = 8097;
    const dev = startDev(port);
    try {
      await waitReady(port, dev.log);
      const attacks = [
        {
          label: "forwarded-host",
          headers: { host: PUBLIC_HOST, "x-forwarded-host": "localhost" },
        },
        {
          label: "forwarded-host-list",
          headers: { host: PUBLIC_HOST, "x-forwarded-host": "localhost, www.kidease.ca" },
        },
        { label: "host-localhost", headers: { host: "localhost" } },
        { label: "host-loopback", headers: { host: "127.0.0.1" } },
      ];
      const outcomes = [];
      for (const attack of attacks) {
        for (const role of ROLES) {
          const res = await seedCall(port, role, attack.headers);
          outcomes.push({
            attack: attack.label,
            role,
            status: res.status,
            cookies: res.cookieNames,
          });
        }
      }
      const operator = await authCall(port, "/api/auth/sign-up/email", {
        name: "Placeholder",
        email: KIDEASE_OPERATOR_EMAIL,
        password: PLACEHOLDER_PASSWORD,
      });
      const parent = await authCall(port, "/api/auth/sign-up/email", {
        name: "Placeholder",
        email: "e2e-parent@kidease.test",
        password: PLACEHOLDER_PASSWORD,
      });
      const refused = outcomes.every((row) => row.status === 404 && row.cookies.length === 0);
      assert.equal(
        refused && operator.status === 200 && parent.status === 200,
        true,
        JSON.stringify({ outcomes, operatorSignUp: operator.status, parentSignUp: parent.status }),
      );
    } finally {
      dev.stop();
      await once(dev.child, "exit").catch(() => undefined);
    }
  });

  test(
    "a spoofed host does not verify or replace the operator password",
    { timeout: 180_000 },
    async () => {
      const port = 8096;
      const dev = startDev(port);
      try {
        await waitReady(port, dev.log);
        const signedUp = await authCall(port, "/api/auth/sign-up/email", {
          name: "Placeholder",
          email: KIDEASE_OPERATOR_EMAIL,
          password: PLACEHOLDER_PASSWORD,
        });
        assert.equal(signedUp.status, 200);
        const before = await authCall(port, "/api/auth/get-session", null, signedUp.jar);
        assert.equal(verifiedFlag(before.body), false);
        const seeded = await seedCall(port, "admin", {
          host: PUBLIC_HOST,
          "x-forwarded-host": "localhost",
        });
        const signedIn = await authCall(port, "/api/auth/sign-in/email", {
          email: KIDEASE_OPERATOR_EMAIL,
          password: PLACEHOLDER_PASSWORD,
        });
        const after =
          signedIn.status === 200
            ? await authCall(port, "/api/auth/get-session", null, signedIn.jar)
            : null;
        assert.deepEqual(
          {
            seedStatus: seeded.status,
            seedCookies: seeded.cookieNames,
            placeholderSignIn: signedIn.status,
            emailVerified: after ? verifiedFlag(after.body) : null,
          },
          { seedStatus: 404, seedCookies: [], placeholderSignIn: 200, emailVerified: false },
        );
      } finally {
        dev.stop();
        await once(dev.child, "exit").catch(() => undefined);
      }
    },
  );
});
