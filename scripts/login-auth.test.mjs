import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import {
  CLOUDFLARE_AUTH_BLOCK_MESSAGE,
  authClientErrorMessage,
  classifyEmailAccounts,
  friendlyAuthError,
  isCloudflareBlockText,
  looksLikeCloudflareAuthBlock,
  messageForEmailAccount,
  oauthOnlyMessage,
  resolveSocialSignInRedirect,
  socialSignInFailedMessage,
  TURNSTILE_EXPIRED_MESSAGE,
  TURNSTILE_FAILED_MESSAGE,
  WRONG_EMAIL_OR_PASSWORD_MESSAGE,
  WRONG_PASSWORD_MESSAGE,
} from "../src/lib/auth/login-errors.ts";
import { friendlyResetMailError } from "../src/lib/auth/reset-errors.ts";
import { NATIVE_APPLE, visibleSignInProviders } from "../src/lib/auth/providers.ts";
import {
  aliasInboundAuthCookies,
  applyExpiredAuthCookies,
  applySharedAuthCookies,
  expireAuthCookieHeaders,
  isAuthSignOutPath,
  isKideasePublicHost,
  mergeSetCookieHeaders,
  readSessionTokenFromHeader,
  requestWithAliasedAuthCookies,
  E2E_SESSION_COOKIE,
  SESSION_TOKEN_COOKIE,
  withE2eSessionCookie,
  SHARED_SESSION_TOKEN_COOKIE,
  SHARED_TWO_FACTOR_DEVICE_COOKIE,
  TWO_FACTOR_DEVICE_COOKIE,
  shareOutboundAuthCookies,
} from "../src/lib/auth/cookies.ts";
import { requestWithLegacyOAuthCallback } from "../src/lib/auth/legacy-oauth-callback.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function read(rel) {
  return readFileSync(join(root, rel), "utf8");
}

describe("password sign-in errors", () => {
  it("tells missing / oauth-only / wrong-password / turnstile / mail apart", () => {
    assert.match(
      friendlyAuthError("Invalid email or password", { kind: "missing", providers: [] }),
      /No KidEase account/,
    );
    assert.match(
      friendlyAuthError("Invalid email or password", { kind: "oauth_only", providers: ["google"] }),
      /Google/,
    );
    assert.equal(
      friendlyAuthError("Invalid email or password", { kind: "has_password", providers: [] }),
      WRONG_PASSWORD_MESSAGE,
    );
    assert.equal(friendlyAuthError("Invalid email or password"), WRONG_EMAIL_OR_PASSWORD_MESSAGE);
    assert.doesNotMatch(WRONG_EMAIL_OR_PASSWORD_MESSAGE, /security check/i);
    assert.doesNotMatch(TURNSTILE_FAILED_MESSAGE, /password/i);
    assert.equal(
      friendlyAuthError("Please complete the security check."),
      "Please complete the security check, then try again.",
    );
    assert.equal(
      friendlyAuthError("Security check failed. Refresh and try again."),
      TURNSTILE_FAILED_MESSAGE,
    );
    assert.equal(
      friendlyAuthError("Security check expired. Complete it again, then try once."),
      TURNSTILE_EXPIRED_MESSAGE,
    );
    assert.equal(friendlyAuthError("SECURITY_CHECK"), TURNSTILE_FAILED_MESSAGE);
    assert.match(
      friendlyAuthError(
        authClientErrorMessage({ code: "SECURITY_CHECK", message: "Sign-in failed" }),
      ),
      /security check/i,
    );
    assert.doesNotMatch(friendlyAuthError("Invalid email or password"), /security check/i);
    assert.match(
      friendlyAuthError("Email is not configured (missing RESEND_API_KEY or SENDGRID_API_KEY)"),
      /RESEND_API_KEY/,
    );
    assert.match(friendlyAuthError("Too many requests"), /Try again in 1 min/);
    assert.match(
      friendlyAuthError("Too many requests. Please try again later."),
      /Try again in 1 min/,
    );
    assert.match(friendlyAuthError("Too many tries. Try again in 15s."), /15s/);
    assert.equal(isCloudflareBlockText("Attention Required! | Cloudflare"), true);
    assert.equal(
      looksLikeCloudflareAuthBlock({
        status: 403,
        statusText: "Forbidden",
        body: "<!DOCTYPE html><title>Attention Required! | Cloudflare</title><p>Sorry, you have been blocked.</p>",
      }),
      true,
    );
    assert.equal(
      looksLikeCloudflareAuthBlock({ status: 403, statusText: "Forbidden", message: "" }),
      true,
    );
    assert.equal(
      looksLikeCloudflareAuthBlock({
        status: 403,
        statusText: "Forbidden",
        message: "Invalid origin",
        code: "INVALID_ORIGIN",
      }),
      false,
    );
    assert.equal(
      authClientErrorMessage({ status: 403, statusText: "Forbidden" }),
      CLOUDFLARE_AUTH_BLOCK_MESSAGE,
    );
    assert.match(
      friendlyAuthError(authClientErrorMessage({ status: 403, statusText: "Forbidden" })),
      /Security filter blocked/,
    );
    assert.equal(
      friendlyResetMailError(
        "<html><title>Attention Required! | Cloudflare</title>Sorry, you have been blocked.</html>",
      ),
      CLOUDFLARE_AUTH_BLOCK_MESSAGE,
    );
    assert.match(friendlyAuthError("Missing or null Origin"), /refresh/);
    assert.match(friendlyAuthError("Failed to create session"), /session could not be saved/);
    assert.equal(
      authClientErrorMessage({ status: 429, statusText: "Too Many Requests" }),
      "Too Many Requests",
    );
    assert.equal(authClientErrorMessage({ message: "" }), "");
    assert.match(
      friendlyAuthError(authClientErrorMessage({ statusText: "Too Many Requests" })),
      /Try again in 1 min/,
    );
    assert.equal(classifyEmailAccounts([]), "missing");
    assert.equal(classifyEmailAccounts([{ providerId: "google", password: null }]), "oauth_only");
    assert.equal(
      classifyEmailAccounts([{ providerId: "credential", password: "hash" }]),
      "has_password",
    );
    assert.match(messageForEmailAccount({ kind: "missing", providers: [] }), /No KidEase account/);
    assert.match(oauthOnlyMessage(["apple"]), /Apple/);
    assert.match(friendlyAuthError("provider not found"), /not configured/);
    assert.match(friendlyAuthError(socialSignInFailedMessage("apple")), /Apple/);
    assert.match(friendlyAuthError("email_not_found"), /did not share an email/);
  });

  it("throws when social sign-in returns no URL (Apple dead-button)", () => {
    assert.throws(() => resolveSocialSignInRedirect({ data: {}, error: null }, "apple"), /Apple/);
    assert.throws(
      () => resolveSocialSignInRedirect({ data: { url: "  " }, error: null }, "apple"),
      /Apple/,
    );
    assert.throws(() => resolveSocialSignInRedirect({ error: { message: "" } }, "apple"), /Apple/);
    assert.throws(
      () => resolveSocialSignInRedirect({ error: { message: "provider not found" } }, "google"),
      /provider not found/,
    );
    assert.equal(
      resolveSocialSignInRedirect({ data: { url: "https://appleid.apple.com/auth" } }, "apple"),
      "https://appleid.apple.com/auth",
    );
  });

  it("hides Apple unless nativeApple is on; login does not fall back to a dead Apple button", () => {
    assert.equal(
      visibleSignInProviders({ nativeGoogle: false, broker: false }).some((p) => p.idp === "apple"),
      false,
    );
    assert.deepEqual(
      visibleSignInProviders({ nativeApple: true, nativeGoogle: false, broker: false }),
      [NATIVE_APPLE],
    );
    const login = read("src/routes/login.tsx");
    const loader = read("src/lib/server/sign-in-providers.ts");
    const client = read("src/lib/auth/client.ts");
    assert.match(read("src/lib/auth/apple-login-flag.ts"), /APPLE_CLIENT_ID/);
    assert.match(read("src/lib/auth/apple-login-flag.ts"), /APPLE_TEAM_ID/);
    assert.match(read("src/lib/auth/apple-login-flag.ts"), /APPLE_KEY_ID/);
    assert.match(read("src/lib/auth/apple-login-flag.ts"), /APPLE_PRIVATE_KEY/);
    assert.match(loader, /nativeApple/);
    assert.doesNotMatch(login, /GROK_PROVIDERS/);
    assert.match(login, /loadSignInProviders/);
    assert.match(loader, /withTimeoutFallback\(\s*getSignInProviders\(\)/);
    assert.match(client, /resolveSocialSignInRedirect/);
  });

  it("login uses the shared mapper and does not enumerate accounts after a failed password", () => {
    const login = read("src/routes/login.tsx");
    assert.match(login, /friendlyAuthError/);
    assert.match(login, /authClientErrorMessage/);
    assert.doesNotMatch(login, /explainEmailSignInFailure/);
    assert.match(login, /resetTurnstile/);
    assert.match(login, /turnstileRequired && !challenge && !reviewerBypass/);
    // Submit is disabled only while busy: autofill without input events and a late
    // Turnstile token must not leave Sign in / Connexion greyed out.
    assert.match(login, /data-ke="email-primary"\s+disabled=\{busy\}/);
    assert.doesNotMatch(login, /turnstileRequired && !token\.trim\(\)/);
    assert.doesNotMatch(login, /data-ke="turnstile-status"/);
    assert.match(read("src/lib/auth/login-stall.ts"), /www\.kidease\.ca\/login/);
    assert.match(login, /releaseStuckLogin\("open-failed"\)/);
    assert.match(login, /t\("forgotPassword"\)/);
    assert.doesNotMatch(login, /function friendlyAuthError/);
  });
});

describe("apex/www session cookies", () => {
  it("aliases the shared cookie onto the __Host- name Better Auth reads", () => {
    assert.equal(isKideasePublicHost("www.kidease.ca"), true);
    assert.equal(isKideasePublicHost("kidease.ca"), true);
    assert.equal(isKideasePublicHost("kidease.grok.me"), false);
    const aliased = aliasInboundAuthCookies(`${SHARED_SESSION_TOKEN_COOKIE}=abc`);
    assert.match(aliased, new RegExp(`${SESSION_TOKEN_COOKIE}=abc`));
    assert.equal(readSessionTokenFromHeader(`${SHARED_SESSION_TOKEN_COOKIE}=abc`), "abc");
    const junkHost = aliasInboundAuthCookies(
      `${SESSION_TOKEN_COOKIE}=x; ${SHARED_SESSION_TOKEN_COOKIE}=shared-token-value-ok`,
    );
    assert.match(junkHost, new RegExp(`${SESSION_TOKEN_COOKIE}=shared-token-value-ok`));
    const hostTok = "a".repeat(32);
    const kept = aliasInboundAuthCookies(
      `${SESSION_TOKEN_COOKIE}=${hostTok}; ${SHARED_SESSION_TOKEN_COOKIE}=bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb`,
    );
    assert.match(kept, new RegExp(`${SESSION_TOKEN_COOKIE}=${hostTok}`));
    const previous = process.env.E2E_ROLE_FIXTURE;
    process.env.E2E_ROLE_FIXTURE = "1";
    try {
      const token = "e".repeat(24);
      const bridged = withE2eSessionCookie(`${E2E_SESSION_COOKIE}=${token}`, "127.0.0.1:8081");
      assert.match(bridged, new RegExp(`${SESSION_TOKEN_COOKIE}=${token}`));
      assert.equal(
        withE2eSessionCookie(`${E2E_SESSION_COOKIE}=${token}`, "www.kidease.ca"),
        `${E2E_SESSION_COOKIE}=${token}`,
      );
      const bridgedRequest = requestWithAliasedAuthCookies(
        new Request("http://127.0.0.1:8081/api/auth/get-session", {
          headers: { host: "127.0.0.1:8081", cookie: `${E2E_SESSION_COOKIE}=${token}` },
        }),
      );
      assert.match(
        bridgedRequest.headers.get("cookie") || "",
        new RegExp(`${SESSION_TOKEN_COOKIE}=${token}`),
      );
      const publicRequest = requestWithAliasedAuthCookies(
        new Request("https://www.kidease.ca/api/auth/get-session", {
          headers: { host: "www.kidease.ca", cookie: `${E2E_SESSION_COOKIE}=${token}` },
        }),
      );
      assert.equal(publicRequest.headers.get("cookie"), `${E2E_SESSION_COOKIE}=${token}`);
    } finally {
      if (previous == null) delete process.env.E2E_ROLE_FIXTURE;
      else process.env.E2E_ROLE_FIXTURE = previous;
    }
  });

  it("duplicates __Host- Set-Cookie as Domain=kidease.ca on public hosts only", () => {
    const hostCookie = `${SESSION_TOKEN_COOKIE}=tok; Path=/; Secure; HttpOnly; SameSite=Lax`;
    const extra = shareOutboundAuthCookies([hostCookie]);
    assert.equal(extra.length, 1);
    assert.match(extra[0], new RegExp(`^${SHARED_SESSION_TOKEN_COOKIE}=tok`));
    assert.match(extra[0], /Domain=kidease\.ca/i);
    assert.doesNotMatch(extra[0], /__Host-/);
    assert.deepEqual(mergeSetCookieHeaders([hostCookie], "kidease.grok.me"), [hostCookie]);
    assert.equal(mergeSetCookieHeaders([hostCookie], "www.kidease.ca").length, 2);
    const shared = applySharedAuthCookies(
      new Request("https://www.kidease.ca/api/auth/sign-in/email", {
        headers: { host: "www.kidease.ca" },
      }),
      new Response(null, { headers: { "set-cookie": hostCookie } }),
    );
    assert.equal(shared.headers.getSetCookie().length, 2);
    const isolated = applySharedAuthCookies(
      new Request("https://kidease.grok.me/api/auth/ok", { headers: { host: "kidease.grok.me" } }),
      new Response(null, { headers: { "set-cookie": hostCookie } }),
    );
    assert.equal(isolated.headers.getSetCookie().length, 1);
  });

  it("sign-out expires host and shared session cookies", () => {
    assert.equal(isAuthSignOutPath("/api/auth/sign-out"), true);
    assert.equal(isAuthSignOutPath("/api/auth/sign-out/"), true);
    assert.equal(isAuthSignOutPath("/api/auth/sign-in/email"), false);
    const local = expireAuthCookieHeaders(false);
    assert.ok(local.some((c) => c.startsWith(`${SESSION_TOKEN_COOKIE}=`) && /Max-Age=0/i.test(c)));
    assert.ok(!local.some((c) => c.includes(SHARED_SESSION_TOKEN_COOKIE)));
    const publicHost = expireAuthCookieHeaders(true);
    assert.ok(
      publicHost.some(
        (c) => c.startsWith(`${SHARED_SESSION_TOKEN_COOKIE}=`) && /Domain=kidease\.ca/i.test(c),
      ),
    );
    const expired = applyExpiredAuthCookies(
      new Request("https://www.kidease.ca/api/auth/sign-out", {
        headers: { host: "www.kidease.ca" },
      }),
      new Response(null, { status: 200 }),
    );
    const names = expired.headers.getSetCookie().map((c) => c.split("=", 1)[0]);
    assert.ok(names.includes(SESSION_TOKEN_COOKIE));
    assert.ok(names.includes(SHARED_SESSION_TOKEN_COOKIE));
    assert.ok(!names.includes(TWO_FACTOR_DEVICE_COOKIE));
    assert.ok(!names.includes(SHARED_TWO_FACTOR_DEVICE_COOKIE));
    assert.ok(!local.some((c) => c.includes(TWO_FACTOR_DEVICE_COOKIE)));
    assert.ok(!publicHost.some((c) => c.includes(TWO_FACTOR_DEVICE_COOKIE)));
  });

  it("auth handler aliases inbound cookies and shares outbound ones", () => {
    const authApi = read("src/routes/api/auth/$.ts");
    const server = read("src/lib/auth/server.ts");
    const twoFa = read("src/lib/server/two-factor.server.ts");
    assert.match(authApi, /requestWithAliasedAuthCookies/);
    assert.match(authApi, /applySharedAuthCookies/);
    assert.match(authApi, /applyExpiredAuthCookies/);
    assert.match(authApi, /isAuthSignOutPath/);
    assert.match(server, /SHARED_SESSION_TOKEN_COOKIE/);
    assert.match(twoFa, /SHARED_TWO_FACTOR_COOKIE/);
    assert.match(twoFa, /SHARED_TWO_FACTOR_DEVICE_COOKIE/);
    assert.match(twoFa, /KIDEASE_COOKIE_DOMAIN/);
  });

  it("Better Auth 1.7 uses signIn.social and keeps the broker oauth2 callback path", () => {
    const client = read("src/lib/auth/client.ts");
    const popup = read("src/lib/auth/popup.server.ts");
    const server = read("src/lib/auth/server.ts");
    const authApi = read("src/routes/api/auth/$.ts");
    assert.doesNotMatch(client, /genericOAuthClient/);
    assert.doesNotMatch(client, /signIn\.oauth2/);
    assert.doesNotMatch(popup, /signInWithOAuth2/);
    assert.match(client, /signIn\.social/);
    assert.match(popup, /signInSocial/);
    const preview = read("src/lib/auth/preview.ts");
    assert.match(server, /brokerOAuthCallbackPath/);
    assert.match(preview, /providerId === "facebook"/);
    assert.match(preview, /return `\/oauth2\/callback\/\$\{providerId\}`/);
    assert.match(authApi, /requestWithLegacyOAuthCallback/);
    const rewritten = requestWithLegacyOAuthCallback(
      new Request("https://www.kidease.ca/api/auth/oauth2/callback/grok-google?code=1"),
    );
    assert.equal(new URL(rewritten.url).pathname, "/api/auth/callback/grok-google");
    const native = requestWithLegacyOAuthCallback(
      new Request("https://www.kidease.ca/api/auth/callback/google?code=1"),
    );
    assert.equal(new URL(native.url).pathname, "/api/auth/callback/google");
  });
});

describe("production email sign-in is not globally rate-limited", () => {
  it("reads Cloudflare/Vercel client IP and raises /sign-in/email above 3/10s", () => {
    const server = read("src/lib/auth/server.ts");
    const authApi = read("src/routes/api/auth/$.ts");
    const pkg = JSON.parse(read("package.json"));
    assert.match(pkg.dependencies["better-auth"], /^~?1\.[67]\./);
    assert.match(server, /cf-connecting-ip/);
    assert.match(server, /"\/sign-in\/email"/);
    assert.match(server, /AUTH_LOGIN_MAX/);
    assert.match(server, /httpOnly: true/);
    assert.match(server, /sameSite: "lax"/);
    assert.match(server, /secure: true/);
    assert.match(server, /emailAndPassword:\s*emailAndPasswordConfig/);
    assert.match(authApi, /code: "AUTH_HANDLER_ERROR"/);
    assert.match(authApi, /return Response\.json\(\{ message/);
    assert.doesNotMatch(authApi, /throw err/);
    const client = read("src/lib/auth/client.ts");
    assert.match(client, /Content-Type": "application\/json"/);
    assert.match(client, /x-turnstile-token/);
    assert.match(client, /CLOUDFLARE_AUTH_BLOCK_MESSAGE/);
    assert.match(read("docs/cloudflare.md"), /\/api\/auth\/\*/);
    assert.match(read("docs/cloudflare.md"), /\/_serverFn\/\*/);
    assert.match(read("src/routes/login.tsx"), /loginMethodsFailed/);
    assert.match(
      read("src/lib/copy-en.ts") + read("src/lib/copy-fr.ts"),
      /security filter may be blocking/i,
    );
    assert.match(read("src/routes/forgot-password.tsx"), /authClientErrorMessage/);
  });
});

describe("Turnstile is single-use and required when the widget is on", () => {
  it("resets the widget after a failed auth post", () => {
    const field = read("src/components/turnstile-field.tsx");
    const login = read("src/routes/login.tsx");
    const forgot = read("src/routes/forgot-password.tsx");
    const reset = read("src/routes/reset-password.tsx");
    assert.match(field, /resetSignal/);
    assert.match(field, /api\.reset/);
    assert.match(field, /pageshow/);
    assert.match(field, /takeChallenge/);
    assert.match(login, /resetSignal=\{resetSignal\}/);
    assert.match(login, /takeChallenge/);
    assert.match(login, /submitLock/);
    assert.match(forgot, /takeChallenge/);
    assert.match(reset, /takeChallenge/);
    assert.match(read("src/lib/auth/client.ts"), /x-captcha-response/);
    assert.match(read("src/routes/api/auth/$.ts"), /headers: request\.headers/);
    assert.match(read("src/routes/api/auth/$.ts"), /readTurnstileTokenFromBody/);
  });

  it("shows a visible managed widget on every password login and reauth surface", () => {
    const field = read("src/components/turnstile-field.tsx");
    const login = read("src/routes/login.tsx");
    const frLogin = read("src/routes/fr.login.tsx");
    const reauthUi = read("src/components/reauth-dialog.tsx");
    const reauthApi = read("src/lib/server/reauth.ts");
    const authApi = read("src/routes/api/auth/$.ts");
    assert.match(field, /appearance: "always"/);
    assert.match(field, /data-ke="turnstile"/);
    assert.doesNotMatch(field, /appearance: "interaction-only"/);
    assert.match(login, /<TurnstileField /);
    assert.match(login, /mode === "up"/);
    assert.match(login, /operator \? "admin-email-first" : "email-sign-in"/);
    assert.match(frLogin, /LoginScreen/);
    assert.match(reauthUi, /<TurnstileField /);
    assert.match(reauthUi, /turnstileToken: challenge/);
    assert.match(reauthApi, /assertTurnstileToken/);
    assert.match(reauthApi, /turnstileToken/);
    assert.match(authApi, /\/sign-in\/email/);
    assert.match(authApi, /\/sign-up\/email/);
    assert.match(authApi, /assertTurnstileToken/);
  });
});
