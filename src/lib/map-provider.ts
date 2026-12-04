/**
 * Google Maps is the only basemap on the website and in the native WebViews.
 *
 * There is no second provider. When the Google script, the key
 * (`gm_authFailure`) or the daily quota fails, map hosts show the calm
 * "map is not available" note and the list stays on the page.
 */

type ClientEnv = { VITE_GOOGLE_MAPS_API_KEY?: string };

function clientEnv(): ClientEnv {
  const env = (import.meta as { env?: ClientEnv }).env;
  return env ?? {};
}

/** Browser key inlined by Vite. Empty when the host did not set one. Never reads a server-only key name. */
export function browserGoogleMapsKey(): string {
  const key = clientEnv().VITE_GOOGLE_MAPS_API_KEY;
  return typeof key === "string" ? key.trim() : "";
}
