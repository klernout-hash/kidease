// Session lookup is not the step under test. authMiddleware already resolved
// a signed-in user id before the handler runs (verify.server.ts requireUserId).
// The handlers are called with that id. This stand-in only lets modules that
// import the session helper load; getThread does not call it.

export const authConfigured = false;

export class UnauthorizedError extends Error {
  status = 401;
  constructor() {
    super("Unauthorized");
    this.name = "UnauthorizedError";
  }
}

export async function getSessionUser() {
  return null;
}

export async function requireUserId() {
  throw new UnauthorizedError();
}

export async function getVerifiedAuthSession() {
  return null;
}

export function readSessionToken() {
  return null;
}

export function authSigningSecret() {
  return null;
}

export const auth = {
  api: {
    getSession: async () => null,
  },
};
