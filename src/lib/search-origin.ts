import { resolveLocationQuery } from "@/components/place-search";
import {
  coerceDirectoryOrigin,
  isChosenSavedOrigin,
  isUntrustedTorontoOrigin,
  localeSuggestsManitoba,
  readClientTimeZone,
  resolveDefaultSearchOrigin,
  searchOriginOrWinnipeg,
  shouldRequestExploreGeolocation,
  trustedSavedOrigin,
  type OriginResolveSource,
  type SearchOrigin,
} from "@/lib/default-origin";
import { isGenericCareQuery } from "@/lib/generic-care-query";
import { clearSavedOrigin, geocode, postalSearchLabel, readSavedOrigin, reverseGeocode } from "@/lib/geo";
import { getDeviceLocation } from "@/lib/native";
import { useAppStore } from "@/lib/store";

export {
  originFromSearchQuery,
  originsMatchSearchQuery,
  searchQueryFromUnknown,
  urlHasGeocodableSearchQuery,
} from "@/lib/search-query";

function applyTrustedSaved(timeZone: string | null) {
  const raw = readSavedOrigin();
  const trusted = trustedSavedOrigin(raw, { timeZone });
  if (raw && !trusted) clearSavedOrigin();
  return trusted;
}

/**
 * Empty /search: street GPS when allowed, else a saved city, else Canadian IP,
 * else Winnipeg. Typed q stays multi-city.
 * A later call (the city query arriving) invalidates an in-flight GPS boot.
 */
let bootGeneration = 0;

export async function bootSearchOrigin(
  incomingQ?: string,
  ssrOrigin?: (SearchOrigin & { source?: OriginResolveSource | string }) | null,
  /**
   * `guess`: the place in the address is one this page wrote there itself from a guess (the
   * network's city or the default). It is applied as that guess, never as the parent's pick.
   */
  opts?: { guess?: "ip" | "default" | null },
) {
  const generation = ++bootGeneration;
  const stale = () => generation !== bootGeneration;
  const setOrigin = useAppStore.getState().setOrigin;
  const setQuery = useAppStore.getState().setQuery;
  const setLocationConsent = useAppStore.getState().setLocationConsent;
  const timeZone = readClientTimeZone();

  if (incomingQ && !isGenericCareQuery(incomingQ)) {
    setQuery(incomingQ);
    const postal = postalSearchLabel(incomingQ);
    const local = geocode(incomingQ);
    // A typed or picked place is the parent's choice. A guess read back from the address is not.
    const source = opts?.guess ?? "manual";
    const explicit = source === "manual";
    if (local) {
      if (!stale()) setOrigin({ ...local, ...(postal ? { label: postal } : {}), explicit }, source);
      return;
    }
    const hit = await resolveLocationQuery(incomingQ);
    if (stale()) return;
    if (hit) setOrigin({ ...hit, ...(postal ? { label: postal } : {}), explicit }, source);
    return;
  }

  // Generic care words stay keywords — settle location from GPS / saved / default.
  if (incomingQ && isGenericCareQuery(incomingQ)) {
    setQuery(incomingQ);
  }

  const saved = applyTrustedSaved(timeZone);
  const consent = useAppStore.getState().locationConsent;
  const askGps = shouldRequestExploreGeolocation({
    consent,
    savedTrusted: Boolean(saved),
  });
  const pos = askGps ? await getDeviceLocation({ precise: true, allowPrompt: false }) : null;
  if (stale()) return;
  if (pos && consent !== "granted") setLocationConsent("granted");
  const gpsAllowed = Boolean(pos) || consent === "granted";
  const fallback =
    ssrOrigin &&
    !isUntrustedTorontoOrigin(ssrOrigin) &&
    !(localeSuggestsManitoba({ timeZone }) && isUntrustedTorontoOrigin(ssrOrigin))
      ? ssrOrigin
      : null;
  const resolved = coerceDirectoryOrigin(
    searchOriginOrWinnipeg(
      resolveDefaultSearchOrigin({
        saved,
        gps: pos,
        gpsAllowed,
        fallback,
        timeZone,
      }),
    ),
    timeZone,
  );
  const label =
    resolved.source === "gps" && pos ? reverseGeocode(pos.lat, pos.lng) || resolved.label : resolved.label;
  // A place saved before 3 Dec 2026 may be a guess. Once the IP names a Canadian city, where the
  // visitor is wins and the old save is dropped. A place the parent picked is never dropped.
  if (resolved.source === "ip" && saved && !isChosenSavedOrigin(saved)) clearSavedOrigin();
  setOrigin(
    {
      lat: resolved.lat,
      lng: resolved.lng,
      label,
      explicit: resolved.source === "gps" || resolved.source === "manual",
      // Re-applying a remembered place keeps the flag it was saved with and writes nothing.
      chosen: resolved.source === "saved" && saved?.chosen === true,
    },
    resolved.source,
  );
  if (label.trim()) setQuery(label);
}
