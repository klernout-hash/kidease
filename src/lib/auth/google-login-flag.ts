export const GOOGLE_SIGNIN_FLAG = "GOOGLE_SIGNIN_ENABLED";

type GoogleSignInEnv = {
  GOOGLE_CLIENT_ID?: string;
  GOOGLE_CLIENT_SECRET?: string;
  GROK_AUTH_CLIENT_ID?: string;
  GROK_AUTH_CLIENT_SECRET?: string;
};

/** Google is offered only when direct OAuth or the broker is configured. */
export function googleSignInOffered(env: GoogleSignInEnv = process.env): {
  native: boolean;
  broker: boolean;
} {
  return {
    native: Boolean(env.GOOGLE_CLIENT_ID?.trim() && env.GOOGLE_CLIENT_SECRET?.trim()),
    broker: Boolean(env.GROK_AUTH_CLIENT_ID?.trim() && env.GROK_AUTH_CLIENT_SECRET?.trim()),
  };
}
