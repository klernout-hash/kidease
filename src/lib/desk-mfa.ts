/**
 * FEATURE_MFA_ALL_DESKS (default off; Kyle decides when to turn it on).
 *
 * On: every owner, staff and admin sign-in needs the second factor (the
 * emailed code or a passkey; both set the same signed 2FA cookie) before any
 * signed-in server function answers. Government already works this way
 * (`gov-middleware.ts`). Parents without a desk are not affected.
 * Off: exactly today's behaviour (admin and support desks still require it).
 *
 * Auth reads the env var only, like FEATURE_PERSISTENT_SESSIONS.
 * No @/ imports: Node tests load this file.
 */
import { envFlagOn } from "./flags.ts";

export const MFA_ALL_DESKS_FLAG = "FEATURE_MFA_ALL_DESKS";

type EnvMap = Record<string, string | undefined>;

export function mfaAllDesksEnabled(env?: EnvMap): boolean {
  const source = env ?? (typeof process !== "undefined" ? process.env : {});
  return envFlagOn(source[MFA_ALL_DESKS_FLAG]);
}

/** Desk people: a centre owner, an active centre member (staff), or the admin. */
export function isDeskPerson(input: { ownsCentre: boolean; activeMember: boolean; admin: boolean }): boolean {
  return input.ownsCentre || input.activeMember || input.admin;
}

export function deskSecondFactorMissing(input: { flagOn: boolean; deskPerson: boolean; verified: boolean }): boolean {
  return input.flagOn && input.deskPerson && !input.verified;
}

/** The daycare desk paths a signed-in owner or staff member lands on. */
export function isCentreDeskPath(path: string): boolean {
  const bare = (String(path || "").split("?")[0] || "").replace(/^\/fr(?=\/|$)/, "") || "/";
  return bare === "/provider" || bare.startsWith("/provider/") || bare.startsWith("/provider.");
}
