export type TurnstileMode = "off" | "enforce";

/**
 * Both keys set → enforce on every host. Previews share the account database
 * with production, so a preview must never accept a missing or rejected token.
 */
export function turnstileMode(input: { siteKey?: string; secretKey?: string }): TurnstileMode {
  const site = (input.siteKey || "").trim();
  const secret = (input.secretKey || "").trim();
  if (!site || !secret) return "off";
  return "enforce";
}
