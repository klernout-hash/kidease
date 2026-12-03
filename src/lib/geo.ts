export type LatLng = { lat: number; lng: number };

export function haversineKm(a: LatLng, b: LatLng) {
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const s =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(s)));
}

function toRad(n: number) {
  return (n * Math.PI) / 180;
}

export const WINNIPEG: LatLng & { label: string; city: string } = {
  lat: 49.8951,
  lng: -97.1384,
  label: "Winnipeg, MB",
  city: "Winnipeg",
};

export type CityHit = LatLng & { label: string; aliases: string[]; province: string };

export const PROVINCES: Array<{
  code: string;
  name: string;
  nameFr: string;
  lat: number;
  lng: number;
  label: string;
}> = [
  { code: "BC", name: "British Columbia", nameFr: "Colombie-Britannique", lat: 49.2827, lng: -123.1207, label: "Vancouver, BC" },
  { code: "AB", name: "Alberta", nameFr: "Alberta", lat: 51.0447, lng: -114.0719, label: "Calgary, AB" },
  { code: "SK", name: "Saskatchewan", nameFr: "Saskatchewan", lat: 52.1332, lng: -106.67, label: "Saskatoon, SK" },
  { code: "MB", name: "Manitoba", nameFr: "Manitoba", lat: 49.8951, lng: -97.1384, label: "Winnipeg, MB" },
  { code: "ON", name: "Ontario", nameFr: "Ontario", lat: 43.6532, lng: -79.3832, label: "Toronto, ON" },
  { code: "QC", name: "Quebec", nameFr: "Québec", lat: 45.5017, lng: -73.5673, label: "Montréal, QC" },
  { code: "NB", name: "New Brunswick", nameFr: "Nouveau-Brunswick", lat: 45.9636, lng: -66.6431, label: "Fredericton, NB" },
  { code: "NS", name: "Nova Scotia", nameFr: "Nouvelle-Écosse", lat: 44.6488, lng: -63.5752, label: "Halifax, NS" },
  { code: "PE", name: "Prince Edward Island", nameFr: "Île-du-Prince-Édouard", lat: 46.2382, lng: -63.1311, label: "Charlottetown, PE" },
  { code: "NL", name: "Newfoundland and Labrador", nameFr: "Terre-Neuve-et-Labrador", lat: 47.5615, lng: -52.7126, label: "St. John's, NL" },
  { code: "YT", name: "Yukon", nameFr: "Yukon", lat: 60.7212, lng: -135.0568, label: "Whitehorse, YT" },
  { code: "NT", name: "Northwest Territories", nameFr: "Territoires du Nord-Ouest", lat: 62.454, lng: -114.3718, label: "Yellowknife, NT" },
  { code: "NU", name: "Nunavut", nameFr: "Nunavut", lat: 63.7467, lng: -68.517, label: "Iqaluit, NU" },
];

/** First letter of a Canadian postal code, except X which splits Nunavut and the Northwest Territories. */
const POSTAL_PROVINCE: Record<string, string> = {
  A: "NL",
  B: "NS",
  C: "PE",
  E: "NB",
  G: "QC",
  H: "QC",
  J: "QC",
  K: "ON",
  L: "ON",
  M: "ON",
  N: "ON",
  P: "ON",
  R: "MB",
  S: "SK",
  T: "AB",
  V: "BC",
  Y: "YT",
};

export function isCanadianProvinceCode(code: string | null | undefined): boolean {
  const value = String(code || "").trim().toUpperCase();
  return PROVINCES.some((row) => row.code === value);
}

/** Best province or territory for a Canadian postal code. Empty when the code is not Canadian. */
export function provinceFromPostalCode(postal: string | null | undefined): string | null {
  const compact = String(postal || "")
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  if (!compact) return null;
  const first = compact[0] || "";
  if (first === "X") {
    const fsa = compact.slice(0, 3);
    if (fsa === "X0A" || fsa === "X0B" || fsa === "X0C") return "NU";
    return "NT";
  }
  return POSTAL_PROVINCE[first] || null;
}

export function provincePin(code: string | null | undefined): { lat: number; lng: number } {
  const value = String(code || "").trim().toUpperCase();
  const hit = PROVINCES.find((row) => row.code === value);
  return { lat: hit?.lat ?? 49.8951, lng: hit?.lng ?? -97.1384 };
}

export const CITIES: CityHit[] = [
  { lat: 49.8951, lng: -97.1384, label: "Winnipeg, MB", province: "MB", aliases: ["winnipeg", "wpg", "r3", "r2"] },
  { lat: 49.887, lng: -97.113, label: "St. Boniface, Winnipeg", province: "MB", aliases: ["st boniface", "saint-boniface", "st. boniface"] },
  { lat: 49.8114, lng: -97.162, label: "Fort Garry, Winnipeg", province: "MB", aliases: ["fort garry"] },
  { lat: 49.9021, lng: -97.0119, label: "Transcona, Winnipeg", province: "MB", aliases: ["transcona"] },
  { lat: 49.948, lng: -97.1348, label: "Seven Oaks, Winnipeg", province: "MB", aliases: ["seven oaks"] },
  { lat: 49.834, lng: -97.1064, label: "St. Vital, Winnipeg", province: "MB", aliases: ["st vital", "st. vital"] },
  { lat: 49.1817, lng: -97.9411, label: "Winkler, MB", province: "MB", aliases: ["winkler", "r6w"] },
  { lat: 49.5258, lng: -96.6845, label: "Steinbach, MB", province: "MB", aliases: ["steinbach", "r5g"] },
  { lat: 49.1919, lng: -98.1014, label: "Morden, MB", province: "MB", aliases: ["morden"] },
  { lat: 49.8485, lng: -99.9501, label: "Brandon, MB", province: "MB", aliases: ["brandon", "r7a"] },
  { lat: 50.411, lng: -96.684, label: "Selkirk, MB", province: "MB", aliases: ["selkirk"] },
  { lat: 49.9728, lng: -98.2926, label: "Portage la Prairie, MB", province: "MB", aliases: ["portage"] },
  { lat: 55.7435, lng: -97.8558, label: "Thompson, MB", province: "MB", aliases: ["thompson"] },
  { lat: 43.6532, lng: -79.3832, label: "Toronto, ON", province: "ON", aliases: ["toronto", "the annex", "m5s", "m6g", "m4", "m5", "m6"] },
  { lat: 43.589, lng: -79.6441, label: "Mississauga, ON", province: "ON", aliases: ["mississauga", "l5"] },
  { lat: 43.7315, lng: -79.7624, label: "Brampton, ON", province: "ON", aliases: ["brampton", "l6"] },
  { lat: 43.8561, lng: -79.337, label: "Markham, ON", province: "ON", aliases: ["markham"] },
  { lat: 43.6833, lng: -79.7667, label: "Vaughan, ON", province: "ON", aliases: ["vaughan"] },
  { lat: 43.2557, lng: -79.8711, label: "Hamilton, ON", province: "ON", aliases: ["hamilton", "l8"] },
  { lat: 43.4516, lng: -80.4925, label: "Kitchener, ON", province: "ON", aliases: ["kitchener", "waterloo", "n2"] },
  { lat: 42.9849, lng: -81.2453, label: "London, ON", province: "ON", aliases: ["london", "n6"] },
  { lat: 45.4215, lng: -75.6972, label: "Ottawa, ON", province: "ON", aliases: ["ottawa", "k1", "k2"] },
  { lat: 44.2312, lng: -76.486, label: "Kingston, ON", province: "ON", aliases: ["kingston"] },
  { lat: 43.589, lng: -79.644, label: "Oakville, ON", province: "ON", aliases: ["oakville"] },
  { lat: 43.0896, lng: -79.0849, label: "Niagara Falls, ON", province: "ON", aliases: ["niagara"] },
  { lat: 46.4917, lng: -80.993, label: "Sudbury, ON", province: "ON", aliases: ["sudbury"] },
  { lat: 48.3809, lng: -89.2477, label: "Thunder Bay, ON", province: "ON", aliases: ["thunder bay"] },
  { lat: 43.8971, lng: -78.8658, label: "Oshawa, ON", province: "ON", aliases: ["oshawa"] },
  { lat: 45.5017, lng: -73.5673, label: "Montréal, QC", province: "QC", aliases: ["montreal", "montréal", "h2", "h3", "h4"] },
  { lat: 45.6066, lng: -73.7124, label: "Laval, QC", province: "QC", aliases: ["laval", "h7"] },
  { lat: 46.8139, lng: -71.208, label: "Québec City, QC", province: "QC", aliases: ["quebec", "québec", "ville de quebec", "ville de québec", "quebec city", "g1"] },
  { lat: 45.4, lng: -71.8991, label: "Sherbrooke, QC", province: "QC", aliases: ["sherbrooke"] },
  { lat: 46.343, lng: -72.5477, label: "Trois-Rivières, QC", province: "QC", aliases: ["trois-rivieres", "trois-rivières"] },
  { lat: 48.427, lng: -71.0689, label: "Saguenay, QC", province: "QC", aliases: ["saguenay", "chicoutimi"] },
  { lat: 45.4772, lng: -75.7016, label: "Gatineau, QC", province: "QC", aliases: ["gatineau"] },
  { lat: 46.8131, lng: -71.207, label: "Lévis, QC", province: "QC", aliases: ["levis", "lévis"] },
  { lat: 49.2827, lng: -123.1207, label: "Vancouver, BC", province: "BC", aliases: ["vancouver", "v6", "v5"] },
  { lat: 49.2488, lng: -122.9805, label: "Burnaby, BC", province: "BC", aliases: ["burnaby"] },
  { lat: 49.1913, lng: -122.849, label: "Surrey, BC", province: "BC", aliases: ["surrey", "v3"] },
  { lat: 49.1666, lng: -123.1336, label: "Richmond, BC", province: "BC", aliases: ["richmond"] },
  { lat: 48.4284, lng: -123.3656, label: "Victoria, BC", province: "BC", aliases: ["victoria", "v8"] },
  { lat: 49.888, lng: -119.496, label: "Kelowna, BC", province: "BC", aliases: ["kelowna"] },
  { lat: 50.9981, lng: -118.1957, label: "Revelstoke, BC", province: "BC", aliases: ["revelstoke"] },
  { lat: 53.9171, lng: -122.7497, label: "Prince George, BC", province: "BC", aliases: ["prince george"] },
  { lat: 49.1659, lng: -123.9401, label: "Nanaimo, BC", province: "BC", aliases: ["nanaimo"] },
  { lat: 51.0447, lng: -114.0719, label: "Calgary, AB", province: "AB", aliases: ["calgary", "t2", "t3"] },
  { lat: 53.5461, lng: -113.4938, label: "Edmonton, AB", province: "AB", aliases: ["edmonton", "t5", "t6"] },
  { lat: 50.0405, lng: -110.6766, label: "Medicine Hat, AB", province: "AB", aliases: ["medicine hat"] },
  { lat: 49.6935, lng: -112.8418, label: "Lethbridge, AB", province: "AB", aliases: ["lethbridge"] },
  { lat: 52.269, lng: -113.8116, label: "Red Deer, AB", province: "AB", aliases: ["red deer"] },
  { lat: 56.7267, lng: -111.379, label: "Fort McMurray, AB", province: "AB", aliases: ["fort mcmurray", "wood buffalo"] },
  { lat: 55.17, lng: -118.7947, label: "Grande Prairie, AB", province: "AB", aliases: ["grande prairie"] },
  { lat: 52.1332, lng: -106.67, label: "Saskatoon, SK", province: "SK", aliases: ["saskatoon", "s7"] },
  { lat: 50.4452, lng: -104.6189, label: "Regina, SK", province: "SK", aliases: ["regina", "s4"] },
  { lat: 53.2033, lng: -105.7531, label: "Prince Albert, SK", province: "SK", aliases: ["prince albert"] },
  { lat: 50.3933, lng: -105.5519, label: "Moose Jaw, SK", province: "SK", aliases: ["moose jaw"] },
  { lat: 44.6488, lng: -63.5752, label: "Halifax, NS", province: "NS", aliases: ["halifax", "dartmouth", "b3"] },
  { lat: 46.1368, lng: -60.1942, label: "Sydney, NS", province: "NS", aliases: ["sydney"] },
  { lat: 45.3669, lng: -63.2797, label: "Truro, NS", province: "NS", aliases: ["truro"] },
  { lat: 45.2733, lng: -66.0633, label: "Saint John, NB", province: "NB", aliases: ["saint john"] },
  { lat: 46.0878, lng: -64.7782, label: "Moncton, NB", province: "NB", aliases: ["moncton"] },
  { lat: 45.9636, lng: -66.6431, label: "Fredericton, NB", province: "NB", aliases: ["fredericton"] },
  { lat: 46.2382, lng: -63.1311, label: "Charlottetown, PE", province: "PE", aliases: ["charlottetown", "c1"] },
  { lat: 46.3934, lng: -63.7902, label: "Summerside, PE", province: "PE", aliases: ["summerside"] },
  { lat: 47.5615, lng: -52.7126, label: "St. John's, NL", province: "NL", aliases: ["st john's", "st. john's", "st johns", "a1"] },
  { lat: 48.95, lng: -57.95, label: "Corner Brook, NL", province: "NL", aliases: ["corner brook"] },
  { lat: 60.7212, lng: -135.0568, label: "Whitehorse, YT", province: "YT", aliases: ["whitehorse", "y1"] },
  { lat: 62.454, lng: -114.3718, label: "Yellowknife, NT", province: "NT", aliases: ["yellowknife", "x1a"] },
  { lat: 63.7467, lng: -68.517, label: "Iqaluit, NU", province: "NU", aliases: ["iqaluit", "x0a"] },
];

const PROVINCE_CITY = /,\s*[A-Z]{2}$/;

/** Closest real cities. Neighbourhood rows (no province code) stay out. */
export function nearestCities(origin: LatLng, limit = 6): CityHit[] {
  const seen = new Set<string>();
  return CITIES.filter((city) => PROVINCE_CITY.test(city.label))
    .map((city) => ({ city, km: haversineKm(origin, city) }))
    .sort((a, b) => a.km - b.km || a.city.label.localeCompare(b.city.label))
    .filter(({ city }) => {
      if (seen.has(city.label)) return false;
      seen.add(city.label);
      return true;
    })
    .slice(0, limit)
    .map((row) => row.city);
}

const FSA_CITY: Array<{ re: RegExp; label: string }> = [
  { re: /^[r][23]/i, label: "Winnipeg, MB" },
  { re: /^r6w/i, label: "Winkler, MB" },
  { re: /^r5g/i, label: "Steinbach, MB" },
  { re: /^r7/i, label: "Brandon, MB" },
  { re: /^[m]/i, label: "Toronto, ON" },
  { re: /^[k][12]/i, label: "Ottawa, ON" },
  { re: /^l[456]/i, label: "Mississauga, ON" },
  { re: /^h7/i, label: "Laval, QC" },
  { re: /^[h]/i, label: "Montréal, QC" },
  { re: /^g1/i, label: "Québec City, QC" },
  { re: /^v[56]/i, label: "Vancouver, BC" },
  { re: /^v8/i, label: "Victoria, BC" },
  { re: /^t[23]/i, label: "Calgary, AB" },
  { re: /^t[56]/i, label: "Edmonton, AB" },
  { re: /^s7/i, label: "Saskatoon, SK" },
  { re: /^s4/i, label: "Regina, SK" },
  { re: /^b3/i, label: "Halifax, NS" },
  { re: /^c1/i, label: "Charlottetown, PE" },
  { re: /^e3/i, label: "Fredericton, NB" },
  { re: /^e1/i, label: "Moncton, NB" },
  { re: /^a1/i, label: "St. John's, NL" },
  { re: /^y1/i, label: "Whitehorse, YT" },
  { re: /^x1a/i, label: "Yellowknife, NT" },
  { re: /^x0a/i, label: "Iqaluit, NU" },
];

function named(part: string) {
  const q = part.toLowerCase();
  return CITIES.find((c) => c.label.toLowerCase() === q || c.label.toLowerCase().includes(q));
}

/** FSA (A1A) or full postal (A1A1A1). City names like Halifax must not match /^h/. */
function looksLikePostalQuery(query: string) {
  const compact = query.replace(/[^a-z0-9]/gi, "");
  return /^[a-z]\d[a-z](?:\d[a-z]\d)?$/i.test(compact);
}

/**
 * "r3c0a1" → "R3C 0A1", "r3c" → "R3C". Null when the text is not a postal code.
 * Search keeps the parent's postal code in the URL instead of the FSA's city.
 */
export function postalSearchLabel(query: string | null | undefined): string | null {
  const compact = String(query || "").replace(/[^a-z0-9]/gi, "").toUpperCase();
  if (!/^[A-Z]\d[A-Z](?:\d[A-Z]\d)?$/.test(compact)) return null;
  return compact.length === 6 ? `${compact.slice(0, 3)} ${compact.slice(3)}` : compact;
}

function foldPlace(value: string) {
  return value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase().trim();
}

const PROVINCE_TAIL =
  /^(?:ab|bc|mb|nb|nl|ns|nt|nu|on|pe|qc|sk|yt|alberta|british columbia|manitoba|new brunswick|newfoundland(?: and labrador)?|nova scotia|northwest territories|nunavut|ontario|prince edward island|quebec|québec|saskatchewan|yukon)\b/;

/**
 * "Winnipeg Beach" and "Winnipegosis" are not Winnipeg.
 * "Winnipeg MB" still is.
 */
export function queryNamesLongerMunicipality(query: string, city: string) {
  const q = foldPlace(query);
  const name = foldPlace(city);
  if (!name || !q.startsWith(name) || q.length <= name.length) return false;
  const rest = q.slice(name.length).replace(/^[\s,]+/, "");
  if (!rest || PROVINCE_TAIL.test(rest)) return false;
  return true;
}

function aliasMatches(query: string, alias: string) {
  const a = foldPlace(alias);
  const q = foldPlace(query);
  if (!a) return false;
  if (q === a) return true;
  if (q.length < 3 || a.length < 3) return false;
  if (queryNamesLongerMunicipality(q, a)) return false;
  if (a.startsWith(q) && q.length >= 4) return true;
  if (q.startsWith(a)) return true;
  return false;
}

/** City name or alias, before a province name. "Québec" is the city, not Montréal. */
export function exactCity(query: string): CityHit | undefined {
  const q = foldPlace(query);
  if (!q) return undefined;
  return CITIES.find((city) => {
    const label = foldPlace(city.label);
    const name = label.split(",")[0]?.trim() || "";
    if (q === label || q === name) return true;
    return city.aliases.some((alias) => foldPlace(alias) === q);
  });
}

/** Iqaluit has almost no listings in a short radius. Say so instead of a blank page. */
export function isIqaluitQuery(value: string | null | undefined) {
  return foldPlace(value || "").includes("iqaluit");
}

export function geocode(query: string): (LatLng & { label: string }) | null {
  const q = query.trim().toLowerCase();
  if (!q) return null;
  const postal = q.replace(/\s+/g, "");
  if (looksLikePostalQuery(postal)) {
    for (const f of FSA_CITY) {
      if (f.re.test(postal)) {
        const hit = named(f.label.toLowerCase());
        if (hit) return { lat: hit.lat, lng: hit.lng, label: hit.label };
      }
    }
  }
  const cityFirst = exactCity(q);
  if (cityFirst) return { lat: cityFirst.lat, lng: cityFirst.lng, label: cityFirst.label };
  const folded = foldPlace(q);
  const prov = PROVINCES.find(
    (p) =>
      foldPlace(p.code) === folded ||
      foldPlace(p.name) === folded ||
      foldPlace(p.nameFr) === folded ||
      foldPlace(p.label).includes(folded),
  );
  if (prov && q.length <= 22 && !exactCity(q)) return { lat: prov.lat, lng: prov.lng, label: prov.label };
  const hit = CITIES.find(
    (c) => c.label.toLowerCase().includes(q) || c.aliases.some((a) => aliasMatches(q, a)),
  );
  return hit ? { lat: hit.lat, lng: hit.lng, label: hit.label } : null;
}

export function reverseGeocode(lat: number, lng: number): string {
  let best = CITIES[0]!;
  let bestD = Infinity;
  const here = { lat, lng };
  for (const c of CITIES) {
    const d = haversineKm(here, c);
    if (d < bestD) {
      bestD = d;
      best = c;
    }
  }
  if (bestD <= 35) return best.label;
  if (bestD <= 120) return `Near ${best.label}`;
  const prov = PROVINCES.find((p) => haversineKm(here, p) === Math.min(...PROVINCES.map((x) => haversineKm(here, x))));
  return prov?.label ?? `${lat.toFixed(2)}, ${lng.toFixed(2)}`;
}

export const ORIGIN_STORAGE_KEY = "kidease-origin";

export type StoredOrigin = LatLng & {
  label: string;
  explicit?: boolean;
  source?: "gps" | "manual" | "saved" | "ip" | "default";
  /** 2 on every place saved after 3 Dec 2026. Older saves have no marker and may be guesses. */
  v?: number;
  /** True only when the parent picked the place (typed it, chose it, or tapped Near me). */
  chosen?: boolean;
};

/** Format marker for a saved place. Keep in step with SAVED_ORIGIN_VERSION in default-origin.ts. */
export const STORED_ORIGIN_VERSION = 2;

export function readSavedOrigin(): StoredOrigin | null {
  if (typeof window === "undefined") return null;
  try {
    const raw = window.localStorage.getItem(ORIGIN_STORAGE_KEY);
    if (!raw) return null;
    const v = JSON.parse(raw) as StoredOrigin;
    if (typeof v.lat === "number" && typeof v.lng === "number" && v.label) {
      return {
        lat: v.lat,
        lng: v.lng,
        label: v.label,
        explicit: v.explicit === true,
        source: v.source,
        ...(v.v === STORED_ORIGIN_VERSION ? { v: STORED_ORIGIN_VERSION, chosen: v.chosen === true } : {}),
      };
    }
  } catch {
    /* ignore */
  }
  return null;
}

export function writeSavedOrigin(origin: StoredOrigin) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(
      ORIGIN_STORAGE_KEY,
      JSON.stringify({
        lat: origin.lat,
        lng: origin.lng,
        label: origin.label,
        explicit: origin.explicit === true,
        source: origin.source,
        // Every new save carries the marker. Only a real pick is marked chosen.
        v: STORED_ORIGIN_VERSION,
        chosen: origin.chosen === true,
      }),
    );
  } catch {
    /* ignore */
  }
}

export function clearSavedOrigin() {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(ORIGIN_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}
