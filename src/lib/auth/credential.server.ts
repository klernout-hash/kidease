import { getRequest } from "@tanstack/react-start/server";
import { UnauthorizedError } from "./unauthorized";

/**
 * Server-only (imports `@tanstack/react-start/server`).
 *
 * Refuse a request that sends no session at all — no cookie, no
 * Authorization header, no forwarded bearer — before Better Auth or the
 * database loads. It proves nothing about a session that is sent;
 * `authMiddleware` still verifies that. Auth switched off
 * (`VITE_AUTH_ENABLED=false`) passes, as it does in `requireUserId`.
 */
export function assertSessionCredentialSent(bearerToken?: string): void {
  if (process.env.VITE_AUTH_ENABLED?.trim() === "false") return;
  if (bearerToken) return;
  const request = getRequest();
  if (!request) return;
  const headers = request.headers;
  if (headers.get("cookie")?.trim() || headers.get("authorization")?.trim()) return;
  throw new UnauthorizedError();
}
