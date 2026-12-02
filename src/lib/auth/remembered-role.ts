/**
 * Save the role a visitor picked before signing in. Pure, so
 * scripts/sentry-issues-1201.test.mjs loads it in Node.
 */
import { isUnauthorizedError } from "./unauthorized.ts";

/**
 * Run the save. Success forgets the remembered role. "Unauthorized" (signed out,
 * or a stale session) keeps it for after sign-in. Any failure resolves: this
 * never becomes an unhandled rejection.
 */
export async function applyRememberedRole(save: () => Promise<unknown>, forget: () => void): Promise<"saved" | "signed-out" | "failed"> {
  try {
    await save();
    forget();
    return "saved";
  } catch (error) {
    if (isUnauthorizedError(error)) return "signed-out";
    forget();
    return "failed";
  }
}
