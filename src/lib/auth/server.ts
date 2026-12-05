/**
 * Self-hosted Better Auth for THIS app (server-only).
 *
 * Pre-wired for live preview + deploy — do not rewrite this file. To enable
 * local email/password, flip the flag in `./email-password` only (see auth skill).
 *
 * The app runs its own Better Auth at `/api/auth/*`, so the session cookie stays
 * on this app's own origin. Sign-in federates to the shared **Grok auth broker**
 * (`GROK_AUTH_ISSUER`) via the `genericOAuth` plugin — the broker brokers the
 * upstream sign-in methods (Google, …) and holds their shared secrets; this
 * app only holds its own client id/secret and names the upstream it wants via
 * each provider's `idp` hint.
 *
 * Tri-mode:
 *   - Vercel production: native Google via `socialProviders.google` when
 *     `GOOGLE_CLIENT_ID` + `GOOGLE_CLIENT_SECRET` are set (callback
 *     `/api/auth/callback/google`), and native Facebook via `socialProviders.facebook`
 *     when `FACEBOOK_CLIENT_ID` + `FACEBOOK_CLIENT_SECRET` are set (callback
 *     `/api/auth/callback/facebook`). Do not rely on the preview broker client.
 *     Production must also set `BETTER_AUTH_SECRET` (never commit one).
 *   - Deployed with broker: the deployer injects a per-app `GROK_AUTH_*` +
 *     `BETTER_AUTH_URL` + `DATABASE_URL`, so federated auth is persisted in
 *     Postgres. Native Google/Facebook and the broker can coexist (`google` vs
 *     `grok-google`). Facebook has no broker path.
 *   - Sandbox live preview: no injection -> falls back to the shared **preview
 *     client** (`./preview`) and derives the preview's `https://*.grok-sandbox.com`
 *     origin from the request, so real sign-in works (no demo users). Sessions
 *     and identities persist in the embedded PGLite DB (same DB as app data);
 *     the process restart wipes both. Live-preview iframe clients use a bearer
 *     token (partitioned cookies) — see `client.ts`.
 *   - Explicitly off (`VITE_AUTH_ENABLED=false`): no providers; per-user server
 *     functions fall back to a dev user (see `verify.server.ts`).
 *
 * NEVER import this from client code — it pulls in `pg` + the preview secret +
 * server-only Better Auth internals. The client uses `@/lib/auth/client`;
 * components read the user via `@/lib/auth/use-current-user`; server functions get
 * a verified id via `@/lib/auth/middleware`.
 */
import { betterAuth } from "better-auth";
import { APIError, createAuthMiddleware } from "better-auth/api";
import { bearer, genericOAuth } from "better-auth/plugins";
import { tanstackStartCookies } from "better-auth/tanstack-start";
import { getCookie, getRequest } from "@tanstack/react-start/server";
import { randomBytes } from "node:crypto";
import { Pool } from "pg";
import { postgresPoolUrl, retryTransient } from "@/lib/pg-url";
import { ensureDbReady, getPglite } from "../db";
import { emailAndPasswordConfig, emailAndPasswordEnabled, emailVerificationConfig } from "./email-password";
import { GROK_PROVIDERS, BROKER_PROVIDERS } from "./providers";
import { appleLoginVisible } from "./apple-login-flag";
import { APPLE_CLIENT_ID, appleClientSecret, appleIdpConfigured, appleIdTokenAudiences } from "./apple-idp";
import { mapAppleProfileToUser } from "./apple-profile";
import {
  GOOGLE_CLIENT_ID,
  GOOGLE_CLIENT_SECRET,
  googleIdpConfigured,
} from "./google-idp";
import { googleSignInEnabled } from "./google-login-flag";
import {
  FACEBOOK_CLIENT_ID,
  FACEBOOK_CLIENT_SECRET,
  FACEBOOK_HOST_UNAVAILABLE,
  FACEBOOK_LOGIN_SCOPES,
  facebookIdpConfigured,
  facebookRedirectUri,
  mapFacebookProfileToUser,
} from "./facebook-idp";
import {
  grokBrokerConfigured,
  grokClientId,
  grokClientSecret,
  grokIssuer,
} from "./broker-env";
import { amazonOAuthConfig } from "./amazon-idp";
import { huaweiOAuthConfig } from "./huawei-idp";
import { amazonSignInVisible, huaweiSignInVisible } from "./store-signin-flags";
import { pgliteDialect } from "./pglite-dialect";
import { brokerOAuthCallbackPath, PREVIEW_ALLOWED_HOSTS } from "./preview";
import {
  aliasInboundAuthCookies,
  e2eSessionCookieHost,
  withE2eSessionCookie,
  isKideasePublicHost,
  readSessionTokenFromHeader,
  SESSION_TOKEN_COOKIE,
  SHARED_SESSION_TOKEN_COOKIE,
  unsignedSessionToken,
} from "./cookies";
import { EMAIL_STATUS_MAX, EMAIL_STATUS_WINDOW_S, emailStatusPlugin } from "./email-status-plugin";
import { AUTH_FORGOT_MAX, AUTH_LOGIN_MAX, AUTH_SIGNUP_MAX } from "@/lib/auth-rate-limit";
import { passkeyPlugin } from "./passkey-plugin";
import { PASSKEY_RATE_MAX } from "@/lib/passkey-policy";
import { VISITOR_ADDRESS_HEADER, visitorAddressLiteral } from "@/lib/server/visitor-address";
import { persistentSessionsEnabled, WEB_REMEMBER_SEC } from "@/lib/persistent-session";
import {
  authHostAllowed,
  isProductionAuthEnv,
  NATIVE_APP_ORIGINS,
  PRODUCTION_AUTH_HOSTS,
  PRODUCTION_AUTH_ORIGINS,
  resetCallbackAllowed,
} from "./trusted-origins";

// Kick (and share) PGLite bootstrap as soon as the auth server module loads.
void ensureDbReady();

/**
 * Preview secret must outlive module reloads: PGLite (and its session rows) is
 * stored on `globalThis`, so an HMR re-eval of this file must NOT mint a new
 * signing secret or every existing session becomes invalid mid-dev. Process
 * restart clears both the secret and PGLite together.
 */
const globalAuthRef = globalThis as typeof globalThis & {
  __grokAuthPreviewSecret__?: string;
};
function previewAuthSecret(): string {
  globalAuthRef.__grokAuthPreviewSecret__ ??= randomBytes(32).toString("hex");
  return globalAuthRef.__grokAuthPreviewSecret__;
}

/** Read an env var, treating empty/whitespace as unset. */
const env = (key: string): string | undefined => {
  const value = process.env[key]?.trim();
  return value ? value : undefined;
};

// Explicit off-switch. The deployer sets `VITE_AUTH_ENABLED=true` when it
// provisions auth; set it to "false" to force auth off everywhere (dev user).
const authDisabled = env("VITE_AUTH_ENABLED") === "false";

// Broker federation: explicit `GROK_AUTH_*` (grok.me / live preview) or the
// shared preview client on non-Vercel hosts. Vercel production does NOT fall
// back to the preview client — use native Google (`GOOGLE_CLIENT_*`) and/or
// native Facebook (`FACEBOOK_CLIENT_*`) there.
/** True when real auth is enforced (broker, native Google/Facebook, Apple, or email). */
export const authConfigured =
  !authDisabled &&
  (grokBrokerConfigured ||
    googleIdpConfigured ||
    facebookIdpConfigured ||
    appleIdpConfigured ||
    huaweiSignInVisible(process.env) ||
    amazonSignInVisible(process.env) ||
    emailAndPasswordEnabled);

// This app's own Better Auth origin. When deployed the deployer injects the
// public URL. In the sandbox live preview there's no fixed URL (each preview gets
// a dynamic `*.grok-sandbox.com` host), so we hand Better Auth a dynamic baseURL:
// it derives the origin per-request from the (proxied) host, validated against the
// preview allowlist, which makes the OAuth `redirect_uri` the concrete preview URL
// the broker's preview client accepts.
const explicitBaseURL = env("BETTER_AUTH_URL");
// Explicit `string[]` (not a readonly tuple) — Better Auth's DynamicBaseURLConfig
// requires a mutable `allowedHosts: string[]`.
const previewAllowedHosts: string[] = [...PREVIEW_ALLOWED_HOSTS];
const sandboxName = env("HOSTNAME");
if (sandboxName) {
  previewAllowedHosts.push(
    sandboxName,
    `${sandboxName}-8080-fuocs`,
    `${sandboxName}-6014-fuocs`,
  );
}
// Local `npm run dev` (port 8080 contract). Browsers may send Origin as any of
// these for the same server — trusting only `localhost` rejects `127.0.0.1` and
// breaks email/password with "Invalid origin".
const LOCAL_DEV_ORIGINS: string[] = [
  "http://localhost:8080",
  "http://127.0.0.1:8080",
  "http://[::1]:8080",
  "http://localhost:8081",
  "http://127.0.0.1:8081",
  "http://[::1]:8081",
];
// Production trusts only the public site. Preview keeps its own hosts, including
// grok.me and kidease*.vercel.app. Those lookalikes are not production origins.
const PREVIEW_SITE_HOSTS = [
  "kidease.grok.me",
  "kidease.vercel.app",
  "kidease-git.vercel.app",
  "kidease-klernout-1129s-projects.vercel.app",
];
const productionAuth = isProductionAuthEnv();
const PRODUCTION_HOSTS: string[] = productionAuth
  ? [...PRODUCTION_AUTH_HOSTS]
  : [...PRODUCTION_AUTH_HOSTS, ...PREVIEW_SITE_HOSTS];
const PRODUCTION_ORIGINS = productionAuth
  ? [...PRODUCTION_AUTH_ORIGINS, ...NATIVE_APP_ORIGINS]
  : [...PRODUCTION_HOSTS.map((h) => `https://${h}`), ...NATIVE_APP_ORIGINS];
const baseURL = {
  allowedHosts: productionAuth
    ? [...PRODUCTION_AUTH_HOSTS]
    : [...PRODUCTION_HOSTS, ...previewAllowedHosts, "localhost", "127.0.0.1", "[::1]"],
  // "auto" makes Better Auth trust http:// for every allowed host, so reset
  // and sign-in callbacks could point at plain http on the public site.
  protocol: productionAuth ? ("https" as const) : ("auto" as const),
  fallback: explicitBaseURL ?? "https://www.kidease.ca",
};

function requestOrigin(request?: Request): string | undefined {
  if (!request) return undefined;
  const raw = request.headers.get("origin") || request.headers.get("referer");
  if (!raw) return undefined;
  try {
    const u = new URL(raw);
    return `${u.protocol}//${u.host}`;
  } catch {
    return undefined;
  }
}

function hostAllowed(host: string): boolean {
  if (PRODUCTION_HOSTS.includes(host.toLowerCase())) return true;
  return authHostAllowed(host);
}

// Origins Better Auth accepts on credentialed POSTs (email sign-up/sign-in, …).
// Missing entries here surface as FORBIDDEN "Invalid origin".
const staticTrustedOrigins: string[] = productionAuth
  ? [...PRODUCTION_ORIGINS]
  : [
      ...(explicitBaseURL ? [explicitBaseURL] : []),
      ...PRODUCTION_ORIGINS,
      "https://*.grok-sandbox.com",
      "http://*.grok-sandbox.com",
      "https://*.grok.me",
      ...previewAllowedHosts,
      ...previewAllowedHosts.flatMap((host) => [`https://${host}`, `http://${host}`]),
      ...LOCAL_DEV_ORIGINS,
    ];

const trustedOrigins = (request?: Request) => {
  const extra: string[] = [];
  const origin = requestOrigin(request);
  if (origin) {
    try {
      // URL.host keeps the port (`127.0.0.1:8081`). hostAllowed compares hostnames.
      const parsed = new URL(origin);
      if (productionAuth && parsed.protocol !== "https:") return [...staticTrustedOrigins];
      if (hostAllowed(parsed.hostname)) extra.push(origin);
    } catch {
      /* ignore */
    }
  }
  return [...staticTrustedOrigins, ...extra];
};

const databaseUrl = env("DATABASE_URL");

/** Neon cold starts drop the first socket. Retry that, then let a real query error through. */
function openAuthPool(url: string) {
  const pool = new Pool({
    connectionString: postgresPoolUrl(url),
    connectionTimeoutMillis: 10_000,
  });
  const query = pool.query.bind(pool);
  pool.query = ((...args: Parameters<typeof pool.query>) =>
    retryTransient(async () => await query(...args))) as typeof pool.query;
  return pool;
}

// Static broker OAuth endpoints (skip OIDC discovery on every sign-in / callback).
// Discovery would cost an extra network hop to the broker before the popup can
// even redirect to Google — the live-preview popup felt stuck on the app for
// that whole round-trip. These paths match the broker's discovery document.
const issuerBase = grokIssuer.replace(/\/+$/, "");
const grokAuthorizationUrl = `${issuerBase}/api/auth/oauth2/authorize`;
const grokTokenUrl = `${issuerBase}/api/auth/oauth2/token`;
const grokUserInfoUrl = `${issuerBase}/api/auth/oauth2/userinfo`;

// Real Postgres when `DATABASE_URL` is set (deployed apps), else the app's
// embedded PGLite (preview) via a Kysely dialect — so Better Auth persists to the
// SAME DB as app data, including email/password users. Both use the Better Auth
// schema from `migrations/0001_auth.sql`.
const database = databaseUrl
  ? openAuthPool(databaseUrl)
  : process.env.VERCEL
    ? undefined
    : { dialect: pgliteDialect(() => getPglite()), type: "postgres" as const };

/** Session token cookie name — also read by the live-preview popup completion page. */
export { SESSION_TOKEN_COOKIE, SHARED_SESSION_TOKEN_COOKIE } from "./cookies";

// Built separately so the `betterAuth({...})` call stays easy to edit without
// breaking brackets (models often trip on the conditional plugin spread).
/**
 * Better Auth 1.7 registers generic OAuth as social providers at
 * `/api/auth/callback/:id`. The Grok preview/production broker clients are
 * already allowlisted for `/api/auth/oauth2/callback/*`. Keep sending that
 * redirect_uri so existing broker registrations still complete.
 */
function genericOAuthWithBrokerCallback(
  options: Parameters<typeof genericOAuth>[0],
) {
  const plugin = genericOAuth(options);
  const init = plugin.init;
  return {
    ...plugin,
    async init(ctx: Parameters<typeof init>[0]) {
      const result = await init(ctx);
      return {
        ...result,
        context: {
          ...result.context,
          socialProviders: result.context.socialProviders.map((provider) => {
            const callbackPath = brokerOAuthCallbackPath(provider.id);
            if (!callbackPath) return provider;
            return { ...provider, callbackPath };
          }),
        },
      };
    },
  };
}

const grokOAuthPlugin =
  googleSignInEnabled(process.env) && grokBrokerConfigured && grokClientId && grokClientSecret
    ? genericOAuthWithBrokerCallback({
      config: BROKER_PROVIDERS.map(({ providerId, idp }) => ({
        providerId,
        clientId: grokClientId as string,
        clientSecret: grokClientSecret as string,
        // Prefer static endpoints over `discoveryUrl` so initiating (and
        // completing) OAuth does not wait on a broker discovery fetch.
        authorizationUrl: grokAuthorizationUrl,
        tokenUrl: grokTokenUrl,
        userInfoUrl: grokUserInfoUrl,
        scopes: ["openid", "profile", "email"],
        // `prompt: "login"` forces the broker to re-authenticate against the
        // upstream on every sign-in instead of silently reusing an existing
        // broker session. Combined with the broker sending Google
        // `prompt=select_account`, the user always gets the account chooser
        // and can pick (or switch) which account to sign in with.
        authorizationUrlParams: { idp, prompt: "login" },
      })),
    })
    : null;

const huaweiOAuth = huaweiOAuthConfig(process.env);
const amazonOAuth = amazonOAuthConfig(process.env);
const storeOAuthConfigs = [huaweiOAuth, amazonOAuth].filter((row) => row != null);
const storeOAuthPlugin = storeOAuthConfigs.length > 0 ? genericOAuth({ config: storeOAuthConfigs }) : null;

const betterAuthSecret = env("BETTER_AUTH_SECRET");

/** Same secret Better Auth uses to sign the session cookie. */
export function authSigningSecret(): string {
  return betterAuthSecret ?? previewAuthSecret();
}
if (process.env.VERCEL && !betterAuthSecret) {
  console.error(
    "[auth] Production must set BETTER_AUTH_SECRET (Vercel server env). " +
      "Do not commit a secret. Without it, sessions cannot be verified across serverless instances.",
  );
}
// Better Auth reads BETTER_AUTH_SECRET only — AUTH_SECRET is unused.
// Rotating the secret drops cookies/JWTs and OAuth token encryption, not
// password hashes (account.password is scrypt/bcrypt, not keyed by this).

const socialProviders = {
  ...(appleIdpConfigured && appleLoginVisible(process.env) && APPLE_CLIENT_ID
    ? {
        apple: {
          clientId: APPLE_CLIENT_ID,
          clientSecret: appleClientSecret() as string,
          // Native identity tokens use the bundle id. Keep this set.
          appBundleIdentifier: env("APPLE_BUNDLE_ID") ?? "ca.kidease.app",
          // Web tokens use the Services ID. Better Auth 1.7 ignores clientId
          // for `aud` once appBundleIdentifier is set, unless audience lists both.
          audience: appleIdTokenAudiences(APPLE_CLIENT_ID, env("APPLE_BUNDLE_ID") ?? "ca.kidease.app"),
          // Better Auth already asks Apple for response_mode=form_post.
          // Name is only present the first time. A relay email is kept.
          mapProfileToUser: mapAppleProfileToUser,
        },
      }
    : {}),
  ...(googleSignInEnabled(process.env) && googleIdpConfigured && GOOGLE_CLIENT_ID && GOOGLE_CLIENT_SECRET
    ? {
        google: {
          clientId: GOOGLE_CLIENT_ID,
          clientSecret: GOOGLE_CLIENT_SECRET,
          prompt: "select_account" as const,
        },
      }
    : {}),
  ...(facebookIdpConfigured && FACEBOOK_CLIENT_ID && FACEBOOK_CLIENT_SECRET
    ? {
        facebook: {
          clientId: FACEBOOK_CLIENT_ID,
          clientSecret: FACEBOOK_CLIENT_SECRET,
          // Better Auth docs show `scopes` (ignored). The provider reads `scope`.
          // Defaults are also email + public_profile; disable them so the
          // consent screen is not asked twice. No other permission is sent.
          disableDefaultScope: true,
          scope: [...FACEBOOK_LOGIN_SCOPES],
          mapProfileToUser: mapFacebookProfileToUser,
        },
      }
    : {}),
};

export const auth = betterAuth({
  baseURL,
  // Deployed apps must set BETTER_AUTH_SECRET. Preview: process-stable secret on
  // globalThis so HMR doesn't invalidate PGLite-backed sessions (see above).
  // Do not mint a production secret in the repo. AUTH_SECRET is not read.
  // Password hashes in account.password are not signed with this secret.
  secret: betterAuthSecret ?? previewAuthSecret(),
  database,

  // CSRF / origin check for credentialed auth POSTs (email sign-up/sign-in, …).
  // See `trustedOrigins` construction above — must cover live preview hosts AND
  // local loopback variants, or clients get "Invalid origin".
  trustedOrigins,

  // Encrypt broker-issued OAuth tokens at rest. Trusted providers may link only
  // when the existing account email is already verified. An unverified password
  // signup cannot be merged into a later Google sign-in. Google and Facebook
  // carry distinct emails, so they stay separate identities.
  account: {
    // OAuth state lives in the verification table. Better Auth 1.7 still also
    // sets a signed state cookie and rejects the callback when that cookie is
    // missing ("State mismatch: State not persisted correctly"). The native
    // sheet is a different cookie jar from the WebView, so /auth/native-start
    // begins Google and Facebook inside the sheet. Do not skip the cookie
    // check for the website.
    storeStateStrategy: "database",
    encryptOAuthTokens: true,
    accountLinking: {
      enabled: true,
      trustedProviders: [
        ...GROK_PROVIDERS.map((p) => p.providerId),
        "apple",
        "google",
        "facebook",
        "huawei",
        "amazon",
      ],
      // A password account must already have a verified email before Google
      // (or any other provider) can merge into it. Otherwise someone can
      // register the parent's email first and inherit the Google sign-in.
      requireLocalEmailVerified: true,
    },
  },

  ...(Object.keys(socialProviders).length > 0 ? { socialProviders } : {}),

  // Do not cache the session in a cookie. cookieCache writes
  // __Host-grok-auth.session_data and blows past Vercel's request header
  // limit (494 REQUEST_HEADER_TOO_LARGE) in Safari.
  session: {
    cookieCache: { enabled: false },
    // Flag off: 7 days, same as before. Flag on: 30 days so "Keep me signed in"
    // matches the cookie Better Auth rewrites. Admin idle stays 30 minutes.
    expiresIn: persistentSessionsEnabled(process.env) ? WEB_REMEMBER_SEC : 60 * 60 * 24 * 7,
    updateAge: 60 * 10,
  },

  // Counts live in the rateLimit table (migration 0019) so a new Vercel
  // instance does not reset the window. Store-reviewer mailboxes skip Turnstile
  // only. They still hit these rules. Cloudflare should rate-limit
  // /api/auth/sign-in/email (and the other /api/auth/sign-in, sign-up, and
  // passkey login paths), not only the /login page.
  rateLimit: {
    enabled: true,
    storage: "database",
    window: 60,
    max: 120,
    customRules: {
      // Every page polls get-session. Phones on carrier NAT share one IP, so the
      // 120/min default can 429 real visitors (they look signed out). Read-only.
      "/get-session": { window: 60, max: 600 },
      "/sign-in/email": { window: 60, max: AUTH_LOGIN_MAX },
      "/sign-up/email": { window: 60, max: AUTH_SIGNUP_MAX },
      "/email-status": { window: EMAIL_STATUS_WINDOW_S, max: EMAIL_STATUS_MAX },
      "/forget-password": { window: 60, max: AUTH_FORGOT_MAX },
      "/request-password-reset": { window: 60, max: AUTH_FORGOT_MAX },
      "/passkey/login/options": { window: 600, max: PASSKEY_RATE_MAX },
      "/passkey/login/verify": { window: 600, max: PASSKEY_RATE_MAX },
      "/passkey/register/options": { window: 600, max: PASSKEY_RATE_MAX },
      "/passkey/register/verify": { window: 600, max: PASSKEY_RATE_MAX },
    },
  },

  // Local email/password — toggled only via `./email-password` (not a plugin).
  // Must pass the full config so forget-password can email a reset link.
  // requireEmailVerification stays unset so a slow mailbox does not lock sign-in.
  ...(emailAndPasswordEnabled ? { emailAndPassword: emailAndPasswordConfig } : {}),

  // Verify-your-email on signup. Uses sendTransactionalMail (Resend → SendGrid → Titan).
  // Independent of Admin notify. sendOnSignUp is the primary; pingNewAccount is backup.
  emailVerification: emailVerificationConfig,

  // `__Host-` prefixed cookies: the browser REFUSES any same-named cookie that
  // carries a `Domain` attribute, so a sibling `*.grok.me` app cannot "toss" a
  // `Domain=.grok.me` session cookie onto this app. `__Host-` requires Secure +
  // Path=/ + no Domain; Better Auth otherwise uses `__Secure-` (which permits
  // Domain), so we drop its auto prefix (`useSecureCookies: false`) and set
  // Secure + the names ourselves. (Browsers allow Secure cookies on
  // `http://localhost`, so local dev still works.)
  advanced: {
    useSecureCookies: false,
    // Session cookies: Secure + SameSite=Lax + Path=/. Better Auth sets HttpOnly
    // on session_token. __Host- names refuse Domain (sibling toss). Admin idle
    // is a shorter 30-min cookie than Parent's 30-day trusted-device path.
    defaultCookieAttributes: { secure: true, sameSite: "lax", path: "/", httpOnly: true },
    // One header that only this server writes (withVisitorAddress below). The
    // rate-limit key used to be the first of cf-connecting-ip, x-real-ip, …, and
    // anyone calling the origin directly could send a new Cf-Connecting-Ip on
    // every request and never reach a cap.
    ipAddress: {
      ipAddressHeaders: [VISITOR_ADDRESS_HEADER],
    },
    cookies: {
      session_token: { name: SESSION_TOKEN_COOKIE },
      session_data: { name: "__Host-grok-auth.session_data" },
      account_data: { name: "__Host-grok-auth.account_data" },
      dont_remember: { name: "__Host-grok-auth.dont_remember" },
    },
  },

  hooks: {
    before: createAuthMiddleware(async (ctx) => {
      if (ctx.path === "/request-password-reset") {
        const body = ctx.body as { redirectTo?: unknown } | undefined;
        if (!resetCallbackAllowed(body?.redirectTo)) {
          throw APIError.from("FORBIDDEN", {
            message: "That reset link address is not allowed.",
            code: "INVALID_REDIRECT_URL",
          });
        }
        return;
      }
      if (ctx.path === "/reset-password/:token") {
        const query = ctx.query as { callbackURL?: unknown } | undefined;
        if (!resetCallbackAllowed(query?.callbackURL)) {
          throw APIError.from("FORBIDDEN", {
            message: "That reset link address is not allowed.",
            code: "INVALID_CALLBACK_URL",
          });
        }
        return;
      }
      if (ctx.path !== "/sign-in/social") return;
      const body = ctx.body as { provider?: string; scopes?: unknown } | undefined;
      if (
        (body?.provider === "google" || body?.provider === "grok-google") &&
        !googleSignInEnabled(process.env)
      ) {
        throw APIError.from("BAD_REQUEST", {
          message: "That sign-in method is not configured on this host. Use email.",
          code: "GOOGLE_SIGNIN_OFF",
        });
      }
      if (body?.provider !== "facebook") return;
      if (body && "scopes" in body) delete body.scopes;
      // Native OAuth starts through auth.api with headers and no Request.
      const host = ctx.request?.headers.get("host") ?? ctx.headers?.get("host");
      if (!facebookRedirectUri(host)) {
        throw APIError.from("BAD_REQUEST", {
          message: FACEBOOK_HOST_UNAVAILABLE,
          code: "FACEBOOK_HOST",
        });
      }
    }),
  },

  plugins: [
    // One genericOAuth provider per upstream (when auth is on), all federating
    // to the broker with the SAME client and differing only by the `idp` hint.
    ...(grokOAuthPlugin ? [grokOAuthPlugin] : []),
    ...(storeOAuthPlugin ? [storeOAuthPlugin] : []),

    // WebAuthn passkeys. Before bearer() so a new session still sets
    // set-auth-token for the Capacitor shell. tanstackStartCookies stays last.
    passkeyPlugin(),

    // Email-first sign-in: does this email already have an account?
    emailStatusPlugin(),

    // Accept `Authorization: Bearer <session-token>` as an alternative to the
    // cookie. Needed for the LIVE PREVIEW: the app runs in an embedded iframe
    // where cookies are partitioned, so after popup sign-in it authenticates with
    // a bearer token instead (see `client.ts` / the `auth` skill). The hook only
    // fires when an Authorization header is present, so the cookie path
    // (deployed apps) is unaffected.
    bearer(),

    // Bridges Better Auth's Set-Cookie into TanStack Start responses. MUST be
    // last so it runs after every other plugin's hooks.
    tanstackStartCookies(),
  ],
});

/**
 * Every auth request gets its rate-limit address from visitorAddress():
 * Cf-Connecting-Ip only when the request reached the platform from a Cloudflare
 * edge, otherwise the address the platform saw. The caller's own copy of the
 * header is always replaced or removed. No address known (a local run with no
 * proxy): no header, as before.
 */
function withVisitorAddress(request: Request): Request {
  const headers = new Headers(request.headers);
  const address = visitorAddressLiteral(headers);
  // Nothing known and nothing sent: the request is passed on untouched.
  if (!address && !headers.has(VISITOR_ADDRESS_HEADER)) return request;
  if (address) headers.set(VISITOR_ADDRESS_HEADER, address);
  else headers.delete(VISITOR_ADDRESS_HEADER);
  // Rebuilt from its parts, the way requestWithAliasedAuthCookies does. `new
  // Request(request, …)` throws on the server framework's request object
  // ("Cannot read properties of undefined (reading 'window')").
  const method = request.method || "GET";
  const init: RequestInit & { duplex?: "half" } = { method, headers };
  if (method !== "GET" && method !== "HEAD") {
    init.body = request.body;
    init.duplex = "half";
  }
  const host = headers.get("x-forwarded-host") || headers.get("host");
  const url = /^https?:/i.test(request.url)
    ? request.url
    : new URL(request.url || "/", `http://${host || "127.0.0.1"}`).href;
  return new Request(url, init);
}

const handleAuthRequest = auth.handler;
auth.handler = (request: Request) => handleAuthRequest(withVisitorAddress(request));

export function readSessionToken(): string | null {
  // DB + idle bootstrap need the unsigned token; cookie value is signed.
  const fromStore =
    getCookie(SESSION_TOKEN_COOKIE) ?? getCookie(SHARED_SESSION_TOKEN_COOKIE) ?? null;
  if (fromStore) return unsignedSessionToken(fromStore);
  const request = getRequest();
  const header = request?.headers.get("cookie");
  const host = request?.headers.get("x-forwarded-host") || request?.headers.get("host");
  const aliased = isKideasePublicHost(host) ? aliasInboundAuthCookies(header) : header;
  const raw = withE2eSessionCookie(aliased, request ? e2eSessionCookieHost(request.headers) : "");
  return unsignedSessionToken(readSessionTokenFromHeader(raw));
}

// Re-exported for convenience; the array lives in the dependency-free
// `providers.ts` so the client can import it too.
export { GROK_PROVIDERS } from "./providers";
