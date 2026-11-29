/**
 * Key for step-up (reauth) cookies, admin idle proofs, two-factor cookies
 * and email-code hashes.
 * Only BETTER_AUTH_SECRET. There is no fallback: without it these proofs are
 * neither issued nor accepted, so admin step-up and two-factor fail closed.
 */
export const STEP_UP_SECRET_MISSING_MESSAGE =
  "Sign-in checks are not set up on this server. Contact KidEase support.";

type SecretEnv = { BETTER_AUTH_SECRET?: string | undefined };

export class StepUpSecretMissingError extends Error {
  constructor() {
    super(STEP_UP_SECRET_MISSING_MESSAGE);
    this.name = "StepUpSecretMissingError";
  }
}

export function stepUpSecret(env: SecretEnv = process.env): string | null {
  const value = String(env.BETTER_AUTH_SECRET || "").trim();
  return value || null;
}

export function requireStepUpSecret(env: SecretEnv = process.env): string {
  const value = stepUpSecret(env);
  if (!value) throw new StepUpSecretMissingError();
  return value;
}
