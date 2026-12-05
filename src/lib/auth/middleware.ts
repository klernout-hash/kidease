import { createMiddleware } from "@tanstack/react-start";

/**
 * Auth middleware for server functions — the standard way to get the caller's
 * verified user id. When deployed the session cookie is same-origin and rides
 * along automatically. In the live preview the client also forwards the bearer
 * token (partitioned cookies) via the `.client` hook below — call sites do not
 * thread it themselves.
 *
 *   import { createServerFn } from "@tanstack/react-start";
 *   import { getSql } from "@/lib/db";
 *   import { authMiddleware } from "@/lib/auth/middleware";
 *
 *   export const listTodos = createServerFn({ method: "GET" })
 *     .middleware([authMiddleware])
 *     .handler(async ({ context }) => {
 *       const sql = await getSql();
 *       return sql`select * from todos where user_id = ${context.userId}`;
 *     });
 *
 * Signed out (auth on — the default, including live preview) -> throws
 * `UnauthorizedError` (see `verify.server.ts`). Only when auth is explicitly
 * disabled (`VITE_AUTH_ENABLED=false`) does it resolve the shared dev user and
 * never throw. Use it on every server function that touches per-user data, and
 * scope every query by `context.userId`.
 */
/**
 * Forward a bearer session without requiring a user. Role chrome must work
 * for guests and for partitioned preview iframes that cannot send cookies.
 */
export const sessionBearerMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const { getBearerToken } = await import("./client");
    return next({ sendContext: { bearerToken: getBearerToken() ?? undefined } });
  })
  .server(async ({ next, context }) => {
    const { assertSameSiteRequest } = await import("./isolation.server");
    assertSameSiteRequest();
    return next({ context: { bearerToken: context.bearerToken as string | undefined } });
  });

export const authMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    // Live preview (partitioned iframe): the session rides a bearer token, not a
    // cookie, so forward it to the server. Null when deployed (cookie auth), so
    // this is a no-op there.
    const { getBearerToken } = await import("./client");
    return next({ sendContext: { bearerToken: getBearerToken() ?? undefined } });
  })
  .server(async ({ next, context }) => {
    // ONLY import `*.server` modules here. This file is dual client/server
    // (bearer hook on the client). A plain `./isolation` path was renamed to
    // `isolation.server.ts` — keep this import in sync so image `tsc` resolves
    // it, and so Vite does not ship `@tanstack/react-start/server` to the browser.
    const { assertSameSiteRequest } = await import("./isolation.server");
    const { requireUserId } = await import("./verify.server");
    // Reject scripted cross-site/sibling requests before touching per-user data.
    assertSameSiteRequest();
    const userId = await requireUserId(context.bearerToken);
    const { rejectGovernmentOnPrivateApi } = await import("@/lib/server/gov-guard.server");
    await rejectGovernmentOnPrivateApi(userId);
    // FEATURE_MFA_ALL_DESKS (off by default): owner, staff and admin sessions need the second factor.
    const { enforceDeskSecondFactor } = await import("@/lib/server/desk-mfa.server");
    await enforceDeskSecondFactor(userId);
    // Markets: an account that belongs to another market stops here. A no-op
    // (no query) while only Canada is switched on, which is every deployment today.
    const { enforceAccountMarket } = await import("@/lib/server/market-guard.server");
    await enforceAccountMarket(userId);
    return next({ context: { userId } });
  });

/**
 * Cheap first step for costly signed-in actions: a request with no session
 * credential at all is refused before the auth stack loads. List it before
 * `authMiddleware`, never instead of it.
 */
export const sessionCredentialMiddleware = createMiddleware({ type: "function" }).server(async ({ next, context }) => {
  const { assertSessionCredentialSent } = await import("./credential.server");
  assertSessionCredentialSent((context as { bearerToken?: string } | undefined)?.bearerToken);
  return next();
});

/**
 * The caller's own email-code step (`/verify-2fa`). Same checks as
 * `authMiddleware`, but a government account may use it: the government desk
 * needs this code before any government read, and these calls only touch the
 * caller's own sign-in challenge and 2FA cookie. Use it for nothing else.
 */
export const secondFactorMiddleware = createMiddleware({ type: "function" })
  .client(async ({ next }) => {
    const { getBearerToken } = await import("./client");
    return next({ sendContext: { bearerToken: getBearerToken() ?? undefined } });
  })
  .server(async ({ next, context }) => {
    const { assertSameSiteRequest } = await import("./isolation.server");
    const { requireUserId } = await import("./verify.server");
    assertSameSiteRequest();
    const userId = await requireUserId(context.bearerToken);
    return next({ context: { userId } });
  });
