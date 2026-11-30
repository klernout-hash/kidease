import assert from "node:assert/strict";
import { describe, it, beforeEach } from "node:test";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { turnstileMode } from "../src/lib/turnstile-mode.ts";
import {
  clientIpFromHeaders,
  isTurnstileIdempotencyKey,
  readTurnstileToken,
  readTurnstileTokenFromBody,
  resetTurnstileVerifyCacheForTests,
  turnstileFailureMessage,
  turnstileIdempotencyKey,
  turnstileRemoteIp,
  verifyTurnstileResponse,
} from "../src/lib/server/turnstile-verify.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

function jsonResponse(body, status = 200) {
  return {
    ok: status >= 200 && status < 300,
    status,
    json: async () => body,
  };
}

describe("Turnstile siteverify", () => {
  beforeEach(() => {
    resetTurnstileVerifyCacheForTests();
  });

  it("mints a stable UUID idempotency key per token", async () => {
    const a = await turnstileIdempotencyKey("tok-a");
    const b = await turnstileIdempotencyKey("tok-a");
    const c = await turnstileIdempotencyKey("tok-b");
    assert.equal(isTurnstileIdempotencyKey(a), true);
    assert.equal(a, b);
    assert.notEqual(a, c);
  });

  it("reads the token from Better Auth or Cloudflare header names", () => {
    assert.equal(readTurnstileToken(new Headers({ "x-turnstile-token": " abc " })), "abc");
    assert.equal(readTurnstileToken(new Headers({ "x-captcha-response": "cap" })), "cap");
    assert.equal(readTurnstileToken(new Headers({ "cf-turnstile-response": "cf" })), "cf");
    assert.equal(readTurnstileToken(new Headers()), "");
  });

  it("prefers Cloudflare's connecting IP", () => {
    assert.equal(
      clientIpFromHeaders(
        new Headers({
          "cf-connecting-ip": "203.0.113.9",
          "x-forwarded-for": "10.0.0.1, 203.0.113.9",
        }),
      ),
      "203.0.113.9",
    );
    assert.equal(clientIpFromHeaders(new Headers({ "x-forwarded-for": "198.51.100.2, 10.0.0.1" })), "198.51.100.2");
  });

  it("siteverify remoteip is only Cloudflare's visitor IP", () => {
    assert.equal(
      turnstileRemoteIp(
        new Headers({
          "cf-connecting-ip": "203.0.113.9",
          "x-real-ip": "10.0.0.8",
          "x-forwarded-for": "10.0.0.1, 203.0.113.9",
        }),
      ),
      "203.0.113.9",
    );
    assert.equal(turnstileRemoteIp(new Headers({ "x-real-ip": "10.0.0.8" })), undefined);
    assert.equal(turnstileRemoteIp(new Headers({ "x-forwarded-for": "198.51.100.2" })), undefined);
  });

  it("reads a widget token from JSON body keys when headers were stripped", () => {
    assert.equal(readTurnstileTokenFromBody({ turnstileToken: " tok " }), "tok");
    assert.equal(readTurnstileTokenFromBody({ "cf-turnstile-response": "cf" }), "cf");
    assert.equal(readTurnstileTokenFromBody({ captchaResponse: "cap" }), "cap");
    assert.equal(readTurnstileTokenFromBody({ email: "a@b.c" }), "");
  });

  it("skips only when mode is off; enforce refuses a missing token", async () => {
    assert.deepEqual(await verifyTurnstileResponse({ token: "", secret: "s", mode: "off" }), {
      ok: true,
      skipped: true,
    });
    const missing = await verifyTurnstileResponse({ token: "", secret: "s", mode: "enforce" });
    assert.equal(missing.ok, false);
    assert.equal(turnstileFailureMessage(missing.errorCodes), "Please complete the security check.");
  });

  it("accepts a successful siteverify and does not call Cloudflare again for the same token", async () => {
    let calls = 0;
    const fetch = async (url, init) => {
      calls += 1;
      const body = String(init?.body || "");
      assert.match(url, /siteverify/);
      assert.match(body, /idempotency_key=/);
      assert.match(body, /remoteip=203\.0\.113\.9/);
      return jsonResponse({ success: true });
    };
    const first = await verifyTurnstileResponse({
      token: "fresh-token",
      secret: "secret",
      mode: "enforce",
      remoteip: "203.0.113.9",
      fetch,
    });
    const second = await verifyTurnstileResponse({
      token: "fresh-token",
      secret: "secret",
      mode: "enforce",
      fetch,
    });
    assert.equal(first.ok, true);
    assert.equal(first.skipped, false);
    assert.equal(second.ok, true);
    assert.equal(second.cached, true);
    assert.equal(calls, 1);
  });

  it("dedupes in-flight siteverify for the same token", async () => {
    let calls = 0;
    const fetch = async () => {
      calls += 1;
      await new Promise((resolve) => setTimeout(resolve, 20));
      return jsonResponse({ success: true });
    };
    const [a, b] = await Promise.all([
      verifyTurnstileResponse({ token: "parallel", secret: "s", mode: "enforce", fetch }),
      verifyTurnstileResponse({ token: "parallel", secret: "s", mode: "enforce", fetch }),
    ]);
    assert.equal(a.ok, true);
    assert.equal(b.ok, true);
    assert.equal(calls, 1);
  });

  it("retries internal-error then succeeds", async () => {
    let calls = 0;
    const fetch = async () => {
      calls += 1;
      if (calls === 1) return jsonResponse({ success: false, "error-codes": ["internal-error"] }, 503);
      return jsonResponse({ success: true });
    };
    const result = await verifyTurnstileResponse({
      token: "retry-me",
      secret: "s",
      mode: "enforce",
      fetch,
      retryDelayMs: 1,
    });
    assert.equal(result.ok, true);
    assert.equal(calls, 2);
  });

  it("fails enforce on timeout-or-duplicate when this process never accepted the token", async () => {
    const result = await verifyTurnstileResponse({
      token: "already-used",
      secret: "s",
      mode: "enforce",
      fetch: async () => jsonResponse({ success: false, "error-codes": ["timeout-or-duplicate"] }),
    });
    assert.equal(result.ok, false);
    assert.match(turnstileFailureMessage(result.errorCodes), /expired/i);
  });

  it("does not retry siteverify after HTTP 200 (token already consumed)", async () => {
    let calls = 0;
    const result = await verifyTurnstileResponse({
      token: "used-once",
      secret: "s",
      mode: "enforce",
      retryDelayMs: 1,
      fetch: async () => {
        calls += 1;
        return jsonResponse({ success: false, "error-codes": ["internal-error"] });
      },
    });
    assert.equal(result.ok, false);
    assert.equal(calls, 1);
  });

  it("refuses a rejected token instead of failing open", async () => {
    const result = await verifyTurnstileResponse({
      token: "bad",
      secret: "s",
      mode: "enforce",
      fetch: async () => jsonResponse({ success: false, "error-codes": ["invalid-input-response"] }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.skipped, false);
  });

  it("refuses when siteverify is unreachable", async () => {
    const result = await verifyTurnstileResponse({
      token: "network-down",
      secret: "s",
      mode: "enforce",
      retryDelayMs: 1,
      fetch: async () => {
        throw new Error("offline");
      },
    });
    assert.equal(result.ok, false);
  });
});

describe("Turnstile login surfaces and production gate", () => {
  it("enforces on every host, including previews, when both keys are set", () => {
    assert.equal(turnstileMode({ siteKey: "", secretKey: "" }), "off");
    assert.equal(turnstileMode({ siteKey: "site", secretKey: "" }), "off");
    assert.equal(turnstileMode({ siteKey: "site", secretKey: "secret" }), "enforce");
  });

  it("mounts a visible managed widget on parent, daycare, admin, FR, and reauth password paths", () => {
    const field = src("src/components/turnstile-field.tsx");
    const login = src("src/routes/login.tsx");
    const frLogin = src("src/routes/fr.login.tsx");
    const reauthUi = src("src/components/reauth-dialog.tsx");
    const reauthApi = src("src/lib/server/reauth.ts");
    const authApi = src("src/routes/api/auth/$.ts");
    const twoFa = src("src/routes/verify-2fa.tsx");
    assert.match(field, /appearance: "always"/);
    assert.match(field, /data-ke="turnstile"/);
    assert.match(login, /<TurnstileField /);
    assert.match(login, /signUp\.email/);
    assert.match(frLogin, /from "@\/routes\/login"/);
    assert.match(frLogin, /<LoginScreen /);
    assert.match(reauthUi, /<TurnstileField /);
    assert.match(reauthUi, /confirmReauthPassword/);
    assert.match(reauthApi, /await assertTurnstileToken\(data\.turnstileToken\)/);
    assert.match(twoFa, /<TurnstileField\s/);
    assert.match(authApi, /authPathNeedsTurnstile/);
    assert.match(authApi, /\/sign-in\/email/);
    assert.match(authApi, /\/sign-up\/email/);
  });

  it("rejects an empty token when Production keys enforce siteverify", async () => {
    const missing = await verifyTurnstileResponse({ token: "", secret: "prod-secret", mode: "enforce" });
    assert.equal(missing.ok, false);
    assert.equal(missing.skipped, false);
    assert.deepEqual(missing.errorCodes, ["missing-input-response"]);
    assert.equal(turnstileFailureMessage(missing.errorCodes), "Please complete the security check.");
  });
});
