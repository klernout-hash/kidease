import { CANADA_CAMERA, isInCanada } from "./canada-origin.ts";
import type { LatLng } from "./geo.ts";
import type { OriginSource } from "./presence.ts";

/** Search can browse from guesses. Listing distance requires a fix or a verified place. */
export function isTrustedListingDistanceOrigin(
  { lat, lng }: LatLng,
  source: OriginSource | null,
  chosen: boolean,
): boolean {
  if (!isInCanada(lat, lng) || (lat === CANADA_CAMERA.lat && lng === CANADA_CAMERA.lng)) return false;
  return source === "gps" || (chosen && (source === "manual" || source === "saved"));
}
