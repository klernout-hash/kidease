import { isShippedLocale, type ShippedLocale } from "./languages.ts";
import {
  englishPath,
  frenchPath,
  isAuthFrPath,
  isFrenchDeskPath,
  isFrPath,
  isPairedPath,
  normalizePathname,
  pathLocale,
} from "./locale-path.ts";

/**
 * Provinces whose first visit defaults to French.
 * Quebec is French. New Brunswick is a choice between English and French
 * from the browser, in `officialLocaleFromPlace`. It is not in this list.
 */
export const GEO_FRENCH_REGIONS = ["QC"] as const;

export const LOCALE_COOKIE = "kidease-locale";
export const LOCALE_COOKIE_MAX_AGE = 60 * 60 * 24 * 365;
/** Set when a manual choice could not be saved to the profile before navigation. */
export const LOCALE_SYNC_KEY = "kidease-locale-sync";

const REGION_ALIASES: Record<string, string> = {
  QC: "QC",
  QUEBEC: "QC",
  "QUÉBEC": "QC",
  NB: "NB",
  "NEW BRUNSWICK": "NB",
  "NOUVEAU-BRUNSWICK": "NB",
  "NOUVEAU BRUNSWICK": "NB",
};

const CRAWLER =
  /googlebot|adsbot-google|mediapartners-google|google-inspectiontool|storebot-google|googleother|bingbot|slurp|duckduckbot|baiduspider|yandexbot|sogou|exabot|facebot|facebookexternalhit|ia_archiver|applebot|semrushbot|ahrefsbot|mj12bot|dotbot|petalbot|bytespider|gptbot|chatgpt-user|claudebot|perplexitybot|amazonbot|linkedinbot|twitterbot|slackbot|whatsapp|telegrambot|discordbot|embedly|pinterestbot|redditbot/i;

export type LocaleDecisionSource = "query" | "profile" | "cookie" | "geo" | "browser" | "india" | "default";

/**
 * Visitors in India (Cloudflare or Vercel country `IN`, or arrival through
 * kidease.co.in, which forwards with `?region=in`). With no saved choice their
 * first-visit language is the first browser language that is a shipped Indian
 * language, else English. Canada is untouched by this path.
 */
export const INDIA_COUNTRY = "IN";
/** Region hint from `?region=in`. It is a place hint only and never a language choice. */
export const REGION_HINT_COOKIE = "kidease-region";
export const REGION_HINT_MAX_AGE = LOCALE_COOKIE_MAX_AGE;
export type RegionHint = "in";

/** The 22 scheduled languages of India. Only shipped ones can be chosen; see shippedIndianLocales. */
export const INDIAN_LOCALES = [
  "pa",
  "hi",
  "bn",
  "te",
  "mr",
  "ta",
  "ur",
  "gu",
  "kn",
  "ml",
  "or",
  "as",
  "brx",
  "doi",
  "ks",
  "kok",
  "mai",
  "mni",
  "ne",
  "sa",
  "sat",
  "sd",
] as const;

export type VisitorLocaleInput = {
  country?: string | null;
  region?: string | null;
  cookie?: string | null;
  profileLocale?: string | null;
  profileChosen?: boolean;
  /** When the signed-in preference could not be read, do not guess from location. */
  profileUnreadable?: boolean;
  /**
   * Browser Accept-Language. Only English and French can affect the
   * first-visit default, and only in New Brunswick. A saved choice ignores it.
   */
  acceptLanguage?: string | null;
  frenchRegions?: readonly string[];
  /** `?lang=` on the URL. Wins over a saved cookie or profile. */
  queryLocale?: string | null;
  /** `?region=in` or the saved region hint cookie. Marks an India visitor; never a language. */
  regionHint?: string | null;
  /** Cloudflare `cf-ipcountry`. Read only to recognise India, so Canadian decisions stay on the Vercel headers. */
  edgeCountry?: string | null;
};

export type VisitorLocaleDecision = {
  locale: ShippedLocale;
  explicit: boolean;
  source: LocaleDecisionSource;
  /** Location must not choose when a saved preference could not be loaded. */
  suppressGeo: boolean;
  /** Set on an India first visit (no saved choice), so the page can offer the language sheet. */
  india?: true;
};

export type VisitorLocaleHint = VisitorLocaleDecision & { redirectTo: string | null };

export function emptyVisitorLocale(): VisitorLocaleHint {
  return { locale: "en", explicit: false, source: "default", suppressGeo: false, redirectTo: null };
}

export type LocaleRedirectInput = VisitorLocaleInput & {
  method?: string | null;
  pathname: string;
  search?: string | null;
  accept?: string | null;
  secFetchDest?: string | null;
  userAgent?: string | null;
  /**
   * Set by the French pack when the browser or device prefers French
   * and nobody has saved a choice. Ignored when unset.
   */
  preferredLocale?: "en" | "fr" | null;
  /** When true, Quebec / French may hop forgot, reset, and 2-step onto `/fr`. */
  frAuthQc?: boolean;
};

export function normalizeGeoRegion(region?: string | null): string {
  let raw = (region || "").trim().toUpperCase();
  if (!raw) return "";
  if (raw.includes("-")) raw = raw.split("-").pop() || raw;
  return REGION_ALIASES[raw] || raw;
}

/**
 * The higher-ranked English or French tag in Accept-Language.
 * Mandarin and the other opt-in languages are ignored.
 */
export function preferredOfficialLanguage(header?: string | null): "en" | "fr" | null {
  const raw = String(header || "").trim();
  if (!raw) return null;
  let best: { lang: "en" | "fr"; q: number } | null = null;
  for (const part of raw.split(",")) {
    const [tagRaw, ...params] = part.trim().split(";");
    const tag = (tagRaw || "").trim().toLowerCase();
    if (!tag || tag === "*") continue;
    const primary = tag.split("-")[0];
    if (primary !== "en" && primary !== "fr") continue;
    let q = 1;
    for (const param of params) {
      const [key, value] = param.trim().split("=");
      if (key?.trim().toLowerCase() === "q") {
        const parsed = Number(value);
        if (Number.isFinite(parsed)) q = parsed;
      }
    }
    if (q <= 0) continue;
    if (!best || q > best.q) best = { lang: primary, q };
  }
  return best?.lang ?? null;
}

/**
 * First-visit English or French. A saved choice is applied earlier.
 * Quebec is French. New Brunswick follows the browser's English or French.
 * Everywhere else is English. Opt-in languages are never chosen here.
 */
export function officialLocaleFromPlace(input: {
  country?: string | null;
  region?: string | null;
  acceptLanguage?: string | null;
  frenchRegions?: readonly string[];
}): "en" | "fr" {
  const regions = input.frenchRegions ?? GEO_FRENCH_REGIONS;
  if (localeFromGeo(input.country, input.region, regions) === "fr") return "fr";
  const country = (input.country || "").trim().toUpperCase();
  const province = normalizeGeoRegion(input.region);
  if (country === "CA" && province === "NB") {
    return preferredOfficialLanguage(input.acceptLanguage) === "fr" ? "fr" : "en";
  }
  return "en";
}

/** Quebec (and any region listed in `regions`) defaults to French. Everyone else gets English. */
export function localeFromGeo(
  country?: string | null,
  region?: string | null,
  regions: readonly string[] = GEO_FRENCH_REGIONS,
): "en" | "fr" {
  const code = (country || "").trim().toUpperCase();
  if (code !== "CA") return "en";
  const province = normalizeGeoRegion(region);
  return regions.includes(province) ? "fr" : "en";
}

export function isSearchCrawler(userAgent?: string | null): boolean {
  return CRAWLER.test(userAgent || "");
}

export function isLocaleDocumentRequest(input: {
  method?: string | null;
  pathname: string;
  accept?: string | null;
  secFetchDest?: string | null;
}): boolean {
  const method = (input.method || "GET").toUpperCase();
  if (method !== "GET" && method !== "HEAD") return false;
  const path = normalizePathname(input.pathname);
  if (
    path.startsWith("/api/") ||
    path === "/api" ||
    path === "/img" ||
    path.startsWith("/_serverFn") ||
    path.startsWith("/assets/") ||
    path.startsWith("/fonts/") ||
    path.startsWith("/icons/") ||
    path.startsWith("/ingest") ||
    path.startsWith("/photos/")
  ) {
    return false;
  }
  if (/\.[a-z0-9]{2,8}$/i.test(path)) return false;
  const dest = (input.secFetchDest || "").trim().toLowerCase();
  if (dest) return dest === "document";
  const accept = (input.accept || "").toLowerCase();
  if (!accept) return true;
  return accept.includes("text/html") || accept.includes("*/*");
}

/**
 * Saved profile, then this browser's cookie, then place.
 * A manual pick is never replaced. The other eight languages stay opt-in.
 */
export function localeFromSearch(search?: string | null): ShippedLocale | null {
  const raw = String(search || "");
  const q = raw.startsWith("?") ? raw.slice(1) : raw;
  const hashAt = q.indexOf("#");
  const query = hashAt >= 0 ? q.slice(0, hashAt) : q;
  try {
    const lang = new URLSearchParams(query).get("lang");
    return isShippedLocale(lang) ? lang : null;
  } catch {
    return null;
  }
}

export function shippedIndianLocales(): ShippedLocale[] {
  return INDIAN_LOCALES.filter((code): code is (typeof INDIAN_LOCALES)[number] & ShippedLocale => isShippedLocale(code));
}

/** `?region=in` (any case). Other values are ignored. */
export function regionFromSearch(search?: string | null): RegionHint | null {
  const raw = String(search || "");
  const q = raw.startsWith("?") ? raw.slice(1) : raw;
  const hashAt = q.indexOf("#");
  const query = hashAt >= 0 ? q.slice(0, hashAt) : q;
  try {
    const region = (new URLSearchParams(query).get("region") || "").trim().toLowerCase();
    return region === "in" ? "in" : null;
  } catch {
    return null;
  }
}

export function readRegionHintCookie(header?: string | null): RegionHint | null {
  const value = (cookieValue(header, REGION_HINT_COOKIE) || "").trim().toLowerCase();
  return value === "in" ? "in" : null;
}

export function regionHintSetCookie(region: RegionHint, secure: boolean): string {
  const secureAttr = secure ? "; Secure" : "";
  return `${REGION_HINT_COOKIE}=${region}; Path=/; Max-Age=${REGION_HINT_MAX_AGE}; SameSite=Lax${secureAttr}`;
}

export function writeRegionHintCookie(region: RegionHint) {
  if (typeof document === "undefined") return;
  document.cookie = regionHintSetCookie(region, window.location.protocol === "https:");
}

/** India by location (Vercel or Cloudflare country `IN`) or by the kidease.co.in region hint. */
export function isIndiaVisitor(input: {
  country?: string | null;
  edgeCountry?: string | null;
  regionHint?: string | null;
}): boolean {
  if ((input.regionHint || "").trim().toLowerCase() === "in") return true;
  const vercel = (input.country || "").trim().toUpperCase();
  if (vercel) return vercel === INDIA_COUNTRY;
  return (input.edgeCountry || "").trim().toUpperCase() === INDIA_COUNTRY;
}

function languageEntries(list: string | readonly string[] | null | undefined): string[] {
  if (Array.isArray(list)) {
    return (list as readonly string[]).map((tag) => String(tag || "").trim().toLowerCase()).filter(Boolean);
  }
  const raw = String(list || "").trim();
  if (!raw) return [];
  return raw
    .split(",")
    .map((part, index) => {
      const [tagRaw, ...params] = part.trim().split(";");
      let q = 1;
      for (const param of params) {
        const [key, value] = param.trim().split("=");
        if (key?.trim().toLowerCase() === "q") {
          const parsed = Number(value);
          if (Number.isFinite(parsed)) q = parsed;
        }
      }
      return { tag: (tagRaw || "").trim().toLowerCase(), q, index };
    })
    .filter((entry) => entry.tag && entry.tag !== "*" && entry.q > 0)
    .sort((a, b) => b.q - a.q || a.index - b.index)
    .map((entry) => entry.tag);
}

/**
 * First browser language (Accept-Language by weight, or navigator.languages in
 * order) whose primary subtag is English or a shipped Indian language.
 * `hi-IN` → hi, `en-IN` → en. Pending (unshipped) languages and every other
 * language are skipped. Null when nothing matches, which means English.
 */
export function indianLocaleFromLanguages(list: string | readonly string[] | null | undefined): ShippedLocale | null {
  const shipped = shippedIndianLocales() as string[];
  for (const tag of languageEntries(list)) {
    const primary = tag.split(/[-_]/)[0];
    if (primary === "en") return "en";
    if (shipped.includes(primary)) return primary as ShippedLocale;
  }
  return null;
}

export function decideVisitorLocale(input: VisitorLocaleInput = {}): VisitorLocaleDecision {
  const regions = input.frenchRegions ?? GEO_FRENCH_REGIONS;
  if (isShippedLocale(input.queryLocale)) {
    return { locale: input.queryLocale, explicit: true, source: "query", suppressGeo: false };
  }
  if (input.profileChosen && isShippedLocale(input.profileLocale)) {
    return { locale: input.profileLocale, explicit: true, source: "profile", suppressGeo: false };
  }
  if (isShippedLocale(input.cookie)) {
    return { locale: input.cookie, explicit: true, source: "cookie", suppressGeo: false };
  }
  if (input.profileUnreadable) {
    return { locale: "en", explicit: false, source: "default", suppressGeo: true };
  }
  if (isIndiaVisitor(input)) {
    const picked = indianLocaleFromLanguages(input.acceptLanguage);
    if (picked && picked !== "en") return { locale: picked, explicit: false, source: "india", suppressGeo: false, india: true };
    return { locale: "en", explicit: false, source: "default", suppressGeo: false, india: true };
  }
  const official = officialLocaleFromPlace({
    country: input.country,
    region: input.region,
    acceptLanguage: input.acceptLanguage,
    frenchRegions: regions,
  });
  if (official === "fr") return { locale: "fr", explicit: false, source: "geo", suppressGeo: false };
  return { locale: "en", explicit: false, source: "default", suppressGeo: false };
}

function pairedForRedirect(pathname: string, frAuthQc?: boolean): boolean {
  if (isAuthFrPath(pathname) && frAuthQc !== true) return false;
  return isPairedPath(pathname);
}

function attachSearch(path: string, search?: string | null): string {
  const raw = (search || "").trim();
  if (!raw || raw === "?" || raw === "#") return path;
  if (raw.startsWith("?") || raw.startsWith("#")) return `${path}${raw}`;
  return `${path}?${raw}`;
}

/**
 * Where a document request should go, or null to serve this URL.
 * Location never pulls a crawler, and never pulls a visitor off an explicit French URL
 * unless they already saved a choice. One hop: the destination matches the decision.
 */
export function localeRedirectTarget(input: LocaleRedirectInput): string | null {
  if (!isLocaleDocumentRequest(input)) return null;
  if (isSearchCrawler(input.userAgent)) return null;
  const queryLocale = localeFromSearch(input.search) ?? (isShippedLocale(input.queryLocale) ? input.queryLocale : null);
  const decision = decideVisitorLocale({ ...input, queryLocale });
  const pathname = normalizePathname(input.pathname);
  // An explicit /fr URL wins over a saved English cookie or profile.
  // French desk paths stay French even when the query asks for English.
  if (isFrPath(pathname) && isFrenchDeskPath(pathname)) return null;
  if (isFrPath(pathname) && queryLocale !== "en") return null;
  if (queryLocale === "en" && isFrPath(pathname)) {
    const next = englishPath(pathname);
    if (normalizePathname(next) === pathname) return null;
    const target = attachSearch(next, input.search);
    return target.startsWith("/") && !target.startsWith("//") ? target : null;
  }
  if (queryLocale === "fr" && !isFrPath(pathname) && pairedForRedirect(pathname, input.frAuthQc)) {
    const next = frenchPath(pathname);
    if (normalizePathname(next) === pathname) return null;
    const target = attachSearch(next, input.search);
    return target.startsWith("/") && !target.startsWith("//") ? target : null;
  }
  if (decision.suppressGeo) return null;
  if (decision.locale !== "en" && decision.locale !== "fr") return null;

  if (!pairedForRedirect(pathname, input.frAuthQc)) return null;

  const current = pathLocale(pathname);
  let desired = decision.locale;
  if (!decision.explicit && input.preferredLocale === "fr") desired = "fr";
  if (!decision.explicit) {
    if (current === "fr") return null;
    if (desired !== "fr") return null;
  }
  if (current === desired) return null;

  const next = desired === "fr" ? frenchPath(pathname) : englishPath(pathname);
  if (normalizePathname(next) === pathname) return null;
  const target = attachSearch(next, input.search);
  if (!target.startsWith("/") || target.startsWith("//")) return null;
  return target;
}

export function localeRedirectHeaders(target: string): Record<string, string> {
  return {
    Location: target,
    "Cache-Control": "private, no-store",
    Vary: LOCALE_VARY,
  };
}

/** Request signals that can change a document's language. */
export const LOCALE_VARY = "Cookie, Accept-Language, x-vercel-ip-country, x-vercel-ip-country-region";
/** India also reads Cloudflare's country header. */
export const INDIA_LOCALE_VARY = `${LOCALE_VARY}, cf-ipcountry`;

function cookieValue(header: string | null | undefined, name: string): string | null {
  for (const part of String(header ?? "").split(";")) {
    const trimmed = part.trim();
    if (!trimmed) continue;
    const eq = trimmed.indexOf("=");
    if (eq <= 0) continue;
    if (trimmed.slice(0, eq).trim() !== name) continue;
    return trimmed.slice(eq + 1).trim();
  }
  return null;
}

export function readLocaleCookie(header?: string | null): ShippedLocale | null {
  const value = cookieValue(header, LOCALE_COOKIE);
  if (!value) return null;
  let decoded = value;
  try {
    decoded = decodeURIComponent(value);
  } catch {
    decoded = value;
  }
  return isShippedLocale(decoded) ? decoded : null;
}

/** Cookie written when someone picks a language. Not HttpOnly, so the switcher can set it. */
export function localeChoiceSetCookie(locale: string, secure: boolean): string {
  const code = isShippedLocale(locale) ? locale : "en";
  const secureAttr = secure ? "; Secure" : "";
  return `${LOCALE_COOKIE}=${encodeURIComponent(code)}; Path=/; Max-Age=${LOCALE_COOKIE_MAX_AGE}; SameSite=Lax${secureAttr}`;
}

export function writeLocaleChoiceCookie(locale: string) {
  if (typeof document === "undefined") return;
  const secure = window.location.protocol === "https:";
  document.cookie = localeChoiceSetCookie(locale, secure);
}
