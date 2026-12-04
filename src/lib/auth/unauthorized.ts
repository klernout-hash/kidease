/**
 * Thrown by `requireUserId` when the caller has no valid session. Carries
 * `status: 401`; the message is a stable contract — match
 * `err.message === "Unauthorized"` client-side to send the visitor to sign-in.
 * Lives here, not in `verify.server.ts`, so a cheap check can throw it
 * without loading Better Auth.
 */
export class UnauthorizedError extends Error {
  readonly status = 401;
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

/** The server's expected "not signed in" answer (UnauthorizedError, 401). Pure. */
export function isUnauthorizedError(error: unknown): boolean {
  if (!error || typeof error !== "object") return String(error ?? "").trim() === "Unauthorized";
  const e = error as { name?: unknown; message?: unknown; status?: unknown; statusCode?: unknown };
  if (e.name === "UnauthorizedError") return true;
  if (e.status === 401 || e.statusCode === 401) return true;
  return String(e.message ?? "").trim() === "Unauthorized";
}
