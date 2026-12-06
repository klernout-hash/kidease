/**
 * Apple App Site Association + Android Digital Asset Links.
 *
 * Served at:
 *   /.well-known/apple-app-site-association
 *   /.well-known/apple-app-site-association.json  (same body; Vercel-friendly alias)
 *   /apple-app-site-association                  (Apple's root fallback)
 *   /apple-app-site-association                  (root mirror for older Apple clients)
 *   /.well-known/assetlinks.json
 *
 * Bundle / application id is the Capacitor appId already in the repo
 * (`ca.kidease.app`). Apple Team ID is NOT in git — do not invent one.
 *
 * Play App Signing and the upload key SHA-256 are the default
 * sha256_cert_fingerprints for ca.kidease.app. Set ANDROID_CERT_SHA256S
 * (alias ANDROID_SHA256_CERT_FINGERPRINTS) on Vercel only to replace that
 * list. Colon hex, comma-separated if more than one.
 *
 * Apple Team ID for 10037493 MANITOBA LTD. is GAUC28WJXZ.
 * APPLE_TEAM_ID (or APNS_TEAM_ID) on Vercel overrides that default.
 *
 * Vite (dev/preview) uses wellKnownAppLinksPlugin(); Nitro production uses
 * server/middleware/well-known-app-links.ts. Both call these builders so the
 * SPA catch-all cannot return HTML for these paths.
 *
 * Apple Pay domain association is composed here too (env-only; 404 when unset).
 */
import { CAP_APP_ID, CAP_APP_LINK_PATHS, CAP_PROD_HOSTNAME } from "./native-permissions.mjs";
import {
  applePayDomainAssociationPayload,
  applePayWellKnownResult,
} from "./well-known-apple-pay.mjs";

export { CAP_APP_ID, CAP_PROD_HOSTNAME, applePayWellKnownResult };

/**
 * Apple Team ID for 10037493 MANITOBA LTD. (Membership).
 * Not a guess. Env APPLE_TEAM_ID / APNS_TEAM_ID still overrides this.
 */
export const APPLE_TEAM_ID_DEFAULT = "GAUC28WJXZ";
/** Same value as APPLE_TEAM_ID_DEFAULT. Name kept for existing imports. */
export const PLACEHOLDER_APPLE_TEAM_ID = APPLE_TEAM_ID_DEFAULT;

export const AASA_PATH = "/.well-known/apple-app-site-association";
export const AASA_JSON_PATH = "/.well-known/apple-app-site-association.json";
/** Apple also probes the site root (no .well-known, no file extension). */
export const AASA_ROOT_PATH = "/apple-app-site-association";
export const ASSETLINKS_PATH = "/.well-known/assetlinks.json";

export const AASA_PATHS = [AASA_PATH, AASA_JSON_PATH, AASA_ROOT_PATH];
export const WELL_KNOWN_APP_LINK_PATHS = [...AASA_PATHS, ASSETLINKS_PATH];

const JSON_CONTENT_TYPE = "application/json";

export function normalizeWellKnownPath(pathname) {
  const raw = String(pathname ?? "").split("?")[0] || "/";
  if (raw.length > 1 && raw.endsWith("/")) return raw.slice(0, -1);
  return raw || "/";
}

export function isWellKnownAppLinksPath(pathname) {
  return WELL_KNOWN_APP_LINK_PATHS.includes(normalizeWellKnownPath(pathname));
}

/**
 * Prefer APPLE_TEAM_ID (Sign in with Apple), then APNS_TEAM_ID (push).
 * Empty / missing → GAUC28WJXZ so the file still 200s with the real Team ID.
 */
export function resolveAppleTeamId(env = process.env) {
  for (const key of ["APPLE_TEAM_ID", "APNS_TEAM_ID"]) {
    const value = String(env?.[key] ?? "").trim();
    if (value) return value;
  }
  return PLACEHOLDER_APPLE_TEAM_ID;
}

/**
 * Play App Signing certificate, then the upload key.
 * These are the fingerprints Play shows for ca.kidease.app.
 */
export const PLAY_SHA256_CERT_FINGERPRINTS = [
  "33:89:F7:45:7E:33:5B:02:97:6F:27:BF:2A:49:DD:73:15:52:6A:9F:48:25:23:02:31:C1:1E:0A:51:27:BD:91",
  "E3:02:0E:FD:A0:52:21:22:FD:9D:F9:FE:C7:D8:D7:8D:F9:D0:8E:C3:53:D0:6F:A5:55:21:82:76:AD:64:16:E5",
  // CI upload keystore (GitHub Actions ANDROID_KEYSTORE_BASE64) that signed 1.0.1 / versionCode 4.
  "75:CE:38:4E:E8:42:03:0B:D4:6C:AB:46:C6:96:C9:D0:1E:CF:03:F3:82:6B:12:63:FA:8A:6B:29:0C:EB:68:83",
];

/**
 * Amazon Appstore signing certificate for ca.kidease.app, from Amazon Developer
 * Console > Appstore Certificate Hashes.
 * Huawei AppGallery has no App signing page for this app: the Huawei build is
 * signed with the same CI upload key already listed in PLAY_SHA256_CERT_FINGERPRINTS
 * (75:CE:38:...:68:83, verified from the signed Huawei APK and AAB), so no extra entry.
 */
export const AMAZON_SHA256_CERT_FINGERPRINTS = [
  "AC:6D:30:68:FB:32:26:39:B8:9D:A0:4F:72:F6:09:53:4D:43:BE:2F:F3:FF:BF:38:B2:0A:BA:8D:48:06:7C:A2",
];

/** Every store's signing fingerprint that Digital Asset Links should trust. */
export const STORE_SHA256_CERT_FINGERPRINTS = [
  ...PLAY_SHA256_CERT_FINGERPRINTS,
  ...AMAZON_SHA256_CERT_FINGERPRINTS,
];

/**
 * Parse ANDROID_CERT_SHA256S, then ANDROID_SHA256_CERT_FINGERPRINTS
 * (comma / semicolon / newline separated). A set value replaces the
 * store fingerprints. Blank or missing env keeps those fingerprints.
 */
export function resolveAndroidSha256Fingerprints(env = process.env) {
  for (const key of ["ANDROID_CERT_SHA256S", "ANDROID_SHA256_CERT_FINGERPRINTS"]) {
    const raw = String(env?.[key] ?? "").trim();
    if (!raw) continue;
    return raw
      .split(/[,;\n]+/)
      .map((part) => part.trim())
      .filter(Boolean);
  }
  return [...STORE_SHA256_CERT_FINGERPRINTS];
}

export function buildAppleAppSiteAssociation(env = process.env) {
  const appID = `${resolveAppleTeamId(env)}.${CAP_APP_ID}`;
  return {
    applinks: {
      apps: [],
      details: [
        {
          appID,
          paths: ["*"],
          appIDs: [appID],
          components: CAP_APP_LINK_PATHS.map(({ path, comment }) => ({
            "/": path,
            comment,
          })),
        },
      ],
    },
    webcredentials: {
      apps: [appID],
    },
  };
}

export function buildAssetLinks(env = process.env) {
  return [
    {
      relation: ["delegate_permission/common.handle_all_urls"],
      target: {
        namespace: "android_app",
        package_name: CAP_APP_ID,
        sha256_cert_fingerprints: resolveAndroidSha256Fingerprints(env),
      },
    },
  ];
}

export function wellKnownStaticPayload(pathname, env = process.env) {
  return wellKnownAppLinksPayload(pathname, env) || applePayDomainAssociationPayload(pathname, env);
}

export function wellKnownAppLinksPayload(pathname, env = process.env) {
  const path = normalizeWellKnownPath(pathname);
  if (AASA_PATHS.includes(path)) {
    return {
      path,
      body: `${JSON.stringify(buildAppleAppSiteAssociation(env), null, 2)}\n`,
      contentType: JSON_CONTENT_TYPE,
    };
  }
  if (path === ASSETLINKS_PATH) {
    return {
      path,
      body: `${JSON.stringify(buildAssetLinks(env), null, 2)}\n`,
      contentType: JSON_CONTENT_TYPE,
    };
  }
  return null;
}

export function wellKnownAppLinksHeaders(contentType = JSON_CONTENT_TYPE) {
  return {
    "content-type": contentType,
    "cache-control": "public, max-age=3600",
  };
}

/** Connect-style middleware for Vite dev + preview (runs before the SPA). */
export function serveWellKnownAppLinks(req, res, next) {
  const method = String(req.method ?? "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") {
    next();
    return;
  }
  const pathOnly = String(req.url ?? "").split("?", 1)[0] ?? "";
  const payload = wellKnownStaticPayload(pathOnly);
  if (!payload) {
    next();
    return;
  }
  const body = Buffer.from(payload.body, "utf8");
  res.statusCode = 200;
  for (const [key, value] of Object.entries(wellKnownAppLinksHeaders(payload.contentType))) {
    res.setHeader(key, value);
  }
  res.setHeader("content-length", String(body.byteLength));
  if (method === "HEAD") {
    res.end();
    return;
  }
  res.end(body);
}

export function wellKnownAppLinksPlugin() {
  return {
    name: "kidease-well-known-app-links",
    configureServer(server) {
      server.middlewares.use(serveWellKnownAppLinks);
    },
    configurePreviewServer(server) {
      server.middlewares.use(serveWellKnownAppLinks);
    },
  };
}
