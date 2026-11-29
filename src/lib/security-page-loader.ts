import { securityPageFlag } from "@/lib/server/privacy-request";

export type SecurityPageFlags = { security: boolean; privacy: boolean };

/** Honest off-state: no facts, no form. Used when the flag read fails. */
export const SECURITY_PAGE_OFF: SecurityPageFlags = { security: false, privacy: false };

/**
 * Route loader for /security, /trust and the /fr pages. Reading the flags here
 * (not in a client effect) lets the server send the facts in the first HTML.
 */
export async function loadSecurityPageFlags(): Promise<SecurityPageFlags> {
  try {
    const flags = await securityPageFlag();
    return { security: flags.security === true, privacy: flags.privacy === true };
  } catch {
    return SECURITY_PAGE_OFF;
  }
}
