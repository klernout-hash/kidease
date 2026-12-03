/**
 * Which basemap the website and the native WebViews use.
 *
 * OpenFreeMap is the default. Google Maps runs only when it is turned on on
 * purpose: `VITE_MAP_PROVIDER=google` (or the `NEXT_PUBLIC_MAP_PROVIDER` alias)
 * AND a browser key in `VITE_GOOGLE_MAPS_API_KEY`. A missing, empty or unknown
 * switch, or a missing key, means OpenFreeMap, so a lost setting can never
 * start Google billing again (Oct 2026 Places spike). A failed Google script or
 * `gm_authFailure` still forces OpenFreeMap for the rest of the page session.
 */

export type MapProviderName = "google" | "openfreemap";

const OPENFREE_MAP = new Set(["openfreemap", "osm", "maplibre", "openstreetmap"]);

type ProviderEnv = {
  VITE_MAP_PROVIDER?: string | null;
  NEXT_PUBLIC_MAP_PROVIDER?: string | null;
  VITE_GOOGLE_MAPS_API_KEY?: string | null;
};

export function mapProviderFromEnv(env: ProviderEnv = {}): MapProviderName {
  const raw = String(env.VITE_MAP_PROVIDER ?? env.NEXT_PUBLIC_MAP_PROVIDER ?? "")
    .trim()
    .toLowerCase();
  if (OPENFREE_MAP.has(raw)) return "openfreemap";
  const key = String(env.VITE_GOOGLE_MAPS_API_KEY ?? "").trim();
  return raw === "google" && key ? "google" : "openfreemap";
}

let forced: MapProviderName | null = null;

/** Session fallback after the Google script or key fails. Not a second build. */
export function forceMapProvider(provider: MapProviderName) {
  forced = provider;
}

export function resetMapProviderForTests() {
  forced = null;
}

function clientEnv(): ProviderEnv {
  const env = (import.meta as { env?: ProviderEnv }).env;
  return env ?? {};
}

export function preferredMapProvider(): MapProviderName {
  if (forced) return forced;
  const env = clientEnv();
  return mapProviderFromEnv(env);
}

/**
 * Browser key inlined by Vite. Empty when the provider is OpenFreeMap,
 * or when the host did not set one. Never reads a server-only key name.
 */
export function browserGoogleMapsKey(): string {
  if (preferredMapProvider() !== "google") return "";
  const key = clientEnv().VITE_GOOGLE_MAPS_API_KEY;
  return typeof key === "string" ? key.trim() : "";
}
