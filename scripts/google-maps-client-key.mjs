/**
 * Browser Google Maps key.
 *
 * Google Maps is the only map, so public JavaScript receives
 * VITE_GOOGLE_MAPS_API_KEY (or GOOGLE_MAPS_API_KEY) when the host sets one.
 * The value is never logged.
 */

/** Empty string when the host did not set a key. Never logs the key. */
export function googleMapsBrowserKey(env = {}) {
  return String(env.VITE_GOOGLE_MAPS_API_KEY || env.GOOGLE_MAPS_API_KEY || "").trim();
}
