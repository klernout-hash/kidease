import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  isCloudflareChallenge,
  judgeProbe,
  previousReadyDeployment,
  rollbackRequest,
  runLiveSmoke,
  smokeConfig,
  smokeSummary,
} from "./live-smoke.mjs";

test("live smoke stays public and rolls back only when Kyle set the secrets", () => {
  const bare = smokeConfig({});
  assert.equal(bare.base, "https://www.kidease.ca");
  assert.equal(bare.canRollback, false);
  assert.equal(bare.token, "");
  const secretsOnly = smokeConfig({ VERCEL_TOKEN: "token", VERCEL_PROJECT_ID: "prj_123" });
  assert.equal(secretsOnly.canRollback, false, "secrets alone must not enable automatic rollback");
  const ready = smokeConfig({
    VERCEL_TOKEN: "token",
    VERCEL_PROJECT_ID: "prj_123",
    VERCEL_ORG_ID: "team_1",
    LIVE_SMOKE_AUTO_ROLLBACK: "1",
  });
  assert.equal(ready.canRollback, true);
  const request = rollbackRequest(ready, "dpl_old");
  assert.match(request.url, /\/v1\/projects\/prj_123\/rollback\/dpl_old/);
  assert.match(request.url, /teamId=team_1/);
  assert.match(request.init.headers.Authorization, /^Bearer token$/);
  const target = previousReadyDeployment([
    { uid: "dpl_new", readyState: "READY", target: "production", created: 20 },
    { uid: "dpl_old", readyState: "READY", target: "production", created: 10 },
    { uid: "dpl_bad", readyState: "ERROR", target: "production", created: 30 },
  ]);
  assert.equal(target.previousId, "dpl_old");
  assert.equal(target.currentId, "dpl_new");
});

test("probes reject the error screen and accept the sign-in redirect", () => {
  const home = { statuses: [200], must: /KidEase/i, forbid: /Something went wrong/i };
  assert.equal(judgeProbe(home, { status: 200, body: "KidEase", location: "" }), "");
  assert.match(judgeProbe(home, { status: 200, body: "Something went wrong", location: "" }), /error screen/);
  const redirect = { statuses: [301, 302, 307, 308], location: /\/login(?:\?|$)/ };
  assert.equal(judgeProbe(redirect, { status: 301, body: "", location: "/login?next=/parent" }), "");
  assert.match(judgeProbe(redirect, { status: 200, body: "", location: "" }), /status 200/);
});

function publicFetch(paths, robotsBody = "User-agent: *\nDisallow: /admin\n") {
  return async (url, init) => {
    const path = new URL(url).pathname;
    paths.push(path);
    assert.equal(init.redirect, "manual");
    assert.ok(!init.method || init.method === "GET");
    assert.equal(init.body, undefined);
    const redirect = path === "/sign-in" ? "/login" : path === "/sign-up" ? "/signup" : "";
    return {
      status: redirect ? 302 : 200,
      text: async () => path === "/robots.txt" ? robotsBody : "KidEase",
      headers: { get: (name) => name === "location" ? redirect : null },
    };
  };
}

test("automatic public smoke checks static robots without calling the mutative health route", async () => {
  const paths = [];
  const verdict = await runLiveSmoke({
    env: { SMOKE_BASE_URL: "https://smoke.invalid" },
    fetchImpl: publicFetch(paths),
    log: () => {},
  });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.rolledBack, false);
  assert.deepEqual(paths, ["/", "/login", "/fr/login", "/robots.txt", "/sign-in", "/sign-up"]);
  assert.ok(paths.every((path) => !path.startsWith("/api/")));
});

test("static robots probe rejects a health-shaped response without running rollback or another route", async () => {
  const paths = [];
  const verdict = await runLiveSmoke({
    env: { SMOKE_BASE_URL: "https://smoke.invalid" },
    fetchImpl: publicFetch(paths, '{"status":"ok"}'),
    log: () => {},
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.rolledBack, false);
  assert.deepEqual(verdict.results.filter((row) => !row.ok).map((row) => row.name), ["robots"]);
  assert.deepEqual(paths, ["/", "/login", "/fr/login", "/robots.txt", "/sign-in", "/sign-up"]);
});

function challengeFetch(paths, challengedPaths, extra = {}) {
  return async (url, init) => {
    const path = new URL(url).pathname;
    paths.push(path);
    if (init.method && init.method !== "GET") {
      paths.push(`VERCEL:${init.method}`);
      return { ok: true, status: 200, json: async () => ({}), text: async () => "", headers: { get: () => null } };
    }
    if (new URL(url).hostname === "api.vercel.com") {
      paths.push("VERCEL:list");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          deployments: [
            { uid: "dpl_new", readyState: "READY", target: "production", created: 20 },
            { uid: "dpl_old", readyState: "READY", target: "production", created: 10 },
          ],
        }),
        headers: { get: () => null },
      };
    }
    if (challengedPaths.includes(path)) {
      return {
        status: 403,
        text: async () => "<html><title>Just a moment...</title><script src=\"/cdn-cgi/challenge-platform/x\"></script></html>",
        headers: { get: (name) => ({ "cf-mitigated": "challenge", server: "cloudflare", "cf-ray": "abc-YYZ" })[name] ?? null },
      };
    }
    if (extra[path]) return extra[path]();
    const redirect = path === "/sign-in" ? "/login" : path === "/sign-up" ? "/signup" : "";
    return {
      status: redirect ? 302 : 200,
      text: async () => (path === "/robots.txt" ? "User-agent: *\n" : "KidEase"),
      headers: { get: (name) => (name === "location" ? redirect : null) },
    };
  };
}

const rollbackEnv = {
  SMOKE_BASE_URL: "https://smoke.invalid",
  VERCEL_TOKEN: "token",
  VERCEL_PROJECT_ID: "prj_123",
  LIVE_SMOKE_AUTO_ROLLBACK: "1",
};

test("Cloudflare challenge pages are recognised and app 403s are not", () => {
  assert.equal(isCloudflareChallenge({ status: 403, body: "", headers: { "cf-mitigated": "challenge" } }), true);
  assert.equal(
    isCloudflareChallenge({ status: 403, body: "Just a moment... challenge-platform", headers: { server: "cloudflare" } }),
    true,
  );
  assert.equal(isCloudflareChallenge({ status: 403, body: "Forbidden", headers: { server: "Vercel" } }), false);
  assert.equal(isCloudflareChallenge({ status: 200, body: "Just a moment", headers: { "cf-mitigated": "challenge" } }), false);
  assert.equal(isCloudflareChallenge({ status: 500, body: "", headers: { "cf-mitigated": "challenge" } }), false);
});

test("an all-challenge run passes with a warning and never calls Vercel, even with rollback enabled", async () => {
  const paths = [];
  const lines = [];
  const verdict = await runLiveSmoke({
    env: rollbackEnv,
    fetchImpl: challengeFetch(paths, ["/", "/login", "/fr/login", "/sign-in", "/sign-up"]),
    log: (line) => lines.push(line),
  });
  assert.equal(verdict.ok, true);
  assert.equal(verdict.challenged, true);
  assert.equal(verdict.rolledBack, false);
  assert.ok(paths.every((p) => !p.startsWith("VERCEL")), "no Vercel API call on a challenge");
  assert.ok(lines.some((line) => line.startsWith("::warning")));
});

test("a real failure mixed with challenges fails but does not roll back", async () => {
  const paths = [];
  const verdict = await runLiveSmoke({
    env: rollbackEnv,
    fetchImpl: challengeFetch(paths, ["/", "/login"], {
      "/robots.txt": () => ({ status: 500, text: async () => "oops", headers: { get: () => null } }),
    }),
    log: () => {},
  });
  assert.equal(verdict.ok, false);
  assert.equal(verdict.challenged, true);
  assert.equal(verdict.rolledBack, false);
  assert.ok(paths.every((p) => !p.startsWith("VERCEL")));
});

test("a real failure with no challenge fails and skips rollback unless it is explicitly enabled", async () => {
  const fail = { "/": () => ({ status: 500, text: async () => "Something went wrong", headers: { get: () => null } }) };
  const off = [];
  const offVerdict = await runLiveSmoke({
    env: { ...rollbackEnv, LIVE_SMOKE_AUTO_ROLLBACK: "" },
    fetchImpl: challengeFetch(off, [], fail),
    log: () => {},
  });
  assert.equal(offVerdict.ok, false);
  assert.equal(offVerdict.rolledBack, false);
  assert.ok(off.every((p) => !p.startsWith("VERCEL")));

  const on = [];
  const onVerdict = await runLiveSmoke({ env: rollbackEnv, fetchImpl: challengeFetch(on, [], fail), log: () => {} });
  assert.equal(onVerdict.ok, false);
  assert.equal(onVerdict.rolledBack, true);
  assert.ok(on.includes("VERCEL:POST"));
});

test("a challenged run is never reported as green", async () => {
  const lines = [];
  const verdict = await runLiveSmoke({
    env: rollbackEnv,
    fetchImpl: challengeFetch([], ["/"]),
    log: (line) => lines.push(line),
  });
  assert.equal(verdict.ok, true, "a challenge still does not fail the run");
  assert.equal(verdict.rolledBack, false);
  const result = lines.find((line) => line.startsWith("[live-smoke] RESULT:"));
  assert.match(result, /CHALLENGED: 1 of \d+ probes not checked \(home page\)\. Not green\./);
  assert.ok(!lines.some((line) => /all \d+ probes checked and ok/.test(line)));
  const summary = smokeSummary(verdict);
  assert.match(summary, /^## Live smoke: NOT CHECKED/);
  assert.match(summary, /\| home \| not checked \(Cloudflare challenge\) \|/);
});

test("the workflow posts a neutral check when probes were challenged and never rolls back for it", () => {
  const wf = readFileSync(new URL("../.github/workflows/live-smoke.yml", import.meta.url), "utf8");
  assert.match(wf, /checks: write/);
  assert.match(wf, /conclusion=neutral/);
  assert.match(wf, /steps\.probe\.outputs\.challenged != '0'/);
  assert.doesNotMatch(wf, /conclusion=success/);
});

test("the pass header is sent only when LIVE_SMOKE_PASS is set", async () => {
  const { smokeHeaders } = await import("./live-smoke.mjs");
  assert.equal(smokeHeaders({})["x-kidease-smoke"], undefined);
  assert.equal(smokeHeaders({ LIVE_SMOKE_PASS: "  " })["x-kidease-smoke"], undefined);
  assert.equal(smokeHeaders({ LIVE_SMOKE_PASS: "made-up-test-value" })["x-kidease-smoke"], "made-up-test-value");
  assert.match(smokeHeaders({})["User-Agent"], /KidEase-LiveSmoke/);
});
