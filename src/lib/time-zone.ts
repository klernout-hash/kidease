import { intlLocale } from "./languages.ts";
/**
 * The viewer's own clock: detect it, pick it by hand, label it.
 *
 * Detection order: the device zone (Intl, also what the iOS / Android
 * WebView reports), when it is a real Canadian zone. Otherwise the person's
 * province (their daycare, then a postal code). Otherwise null: we never
 * fall back to one city without saying so.
 * No app imports, so node tests load this file directly.
 */
import { isValidTimeZone } from "./family-time.ts";
import { govZoneLabel } from "./gov/as-of.ts";
import { provinceFromPostalCode } from "./geo.ts";
import { provinceTimezone } from "./province-timezone.ts";

export type CanadaZoneId =
  | "pacific"
  | "yukon"
  | "mountain"
  | "saskatchewan"
  | "central"
  | "eastern"
  | "atlantic"
  | "newfoundland";

export type CanadaZoneOption = {
  id: CanadaZoneId;
  zone: string;
  en: string;
  fr: string;
  /** Short label used beside the name: "Central (CT)". */
  abbrEn: string;
  abbrFr: string;
};

/** The manual picker. Canadian zones only, west to east. */
export const CANADA_TIME_ZONES: readonly CanadaZoneOption[] = [
  { id: "pacific", zone: "America/Vancouver", en: "Pacific – Vancouver", fr: "Pacifique – Vancouver", abbrEn: "PT", abbrFr: "HP" },
  { id: "yukon", zone: "America/Whitehorse", en: "Yukon – Whitehorse", fr: "Yukon – Whitehorse", abbrEn: "UTC−7", abbrFr: "UTC−7" },
  { id: "mountain", zone: "America/Edmonton", en: "Mountain – Edmonton", fr: "Rocheuses – Edmonton", abbrEn: "MT", abbrFr: "HR" },
  {
    id: "saskatchewan",
    zone: "America/Regina",
    en: "Saskatchewan – Regina (no DST)",
    fr: "Saskatchewan – Regina (sans heure avancée)",
    abbrEn: "CST",
    abbrFr: "HNC",
  },
  { id: "central", zone: "America/Winnipeg", en: "Central – Winnipeg", fr: "Centre – Winnipeg", abbrEn: "CT", abbrFr: "HC" },
  { id: "eastern", zone: "America/Toronto", en: "Eastern – Toronto", fr: "Est – Toronto", abbrEn: "ET", abbrFr: "HE" },
  { id: "atlantic", zone: "America/Halifax", en: "Atlantic – Halifax", fr: "Atlantique – Halifax", abbrEn: "AT", abbrFr: "HA" },
  { id: "newfoundland", zone: "America/St_Johns", en: "Newfoundland – St. John’s", fr: "Terre-Neuve – St. John’s", abbrEn: "NT", abbrFr: "HT" },
];

/** Every IANA zone used in Canada, mapped to its picker row. */
const CANADA_ZONE_REGION: Record<string, CanadaZoneId> = {
  "America/Vancouver": "pacific",
  "America/Whitehorse": "yukon",
  "America/Dawson": "yukon",
  "America/Edmonton": "mountain",
  "America/Yellowknife": "mountain",
  "America/Inuvik": "mountain",
  "America/Cambridge_Bay": "mountain",
  "America/Dawson_Creek": "mountain",
  "America/Fort_Nelson": "mountain",
  "America/Creston": "mountain",
  "America/Regina": "saskatchewan",
  "America/Swift_Current": "saskatchewan",
  "America/Winnipeg": "central",
  "America/Rainy_River": "central",
  "America/Rankin_Inlet": "central",
  "America/Resolute": "central",
  "America/Toronto": "eastern",
  "America/Montreal": "eastern",
  "America/Nipigon": "eastern",
  "America/Thunder_Bay": "eastern",
  "America/Iqaluit": "eastern",
  "America/Pangnirtung": "eastern",
  "America/Atikokan": "eastern",
  "America/Coral_Harbour": "eastern",
  "America/Halifax": "atlantic",
  "America/Glace_Bay": "atlantic",
  "America/Moncton": "atlantic",
  "America/Goose_Bay": "atlantic",
  "America/Blanc-Sablon": "atlantic",
  "America/St_Johns": "newfoundland",
  "Canada/Pacific": "pacific",
  "Canada/Yukon": "yukon",
  "Canada/Mountain": "mountain",
  "Canada/Saskatchewan": "saskatchewan",
  "Canada/Central": "central",
  "Canada/Eastern": "eastern",
  "Canada/Atlantic": "atlantic",
  "Canada/Newfoundland": "newfoundland",
};

export function canadaZoneOption(zone: string | null | undefined): CanadaZoneOption | null {
  const region = CANADA_ZONE_REGION[String(zone || "").trim()];
  return region ? (CANADA_TIME_ZONES.find((row) => row.id === region) ?? null) : null;
}

/** True for a real IANA zone that is used somewhere in Canada. */
export function isCanadaTimeZone(zone: string | null | undefined): zone is string {
  return isValidTimeZone(zone) && canadaZoneOption(zone) !== null;
}

export type TimeZoneSource = "device" | "province" | "postal";

export type DetectedTimeZone = { zone: string; source: TimeZoneSource } | null;

/**
 * Best zone for this person right now. A device zone outside Canada (a trip,
 * or a desktop left on UTC) does not win over their province.
 */
export function detectTimeZone(input: {
  deviceZone?: string | null;
  province?: string | null;
  postalCode?: string | null;
}): DetectedTimeZone {
  const device = String(input.deviceZone || "").trim();
  if (isCanadaTimeZone(device)) return { zone: device, source: "device" };
  const fromProvince = provinceTimezone(input.province);
  if (fromProvince) return { zone: fromProvince, source: "province" };
  const fromPostal = provinceTimezone(provinceFromPostalCode(input.postalCode));
  if (fromPostal) return { zone: fromPostal, source: "postal" };
  return null;
}

/**
 * Write the detected zone only when Automatic is on and it is new.
 * Returns the zone to save, or null to leave the account alone.
 */
export function autoTimeZoneUpdate(input: {
  auto: boolean;
  saved: string | null | undefined;
  detected: DetectedTimeZone;
}): string | null {
  if (!input.auto || !input.detected) return null;
  const saved = String(input.saved || "").trim();
  return input.detected.zone === saved ? null : input.detected.zone;
}

/** "Central (CT)" / "Centre (HC)". Unknown zones show their IANA name. */
export function timeZoneShortLabel(zone: string | null | undefined, locale: "en" | "fr"): string {
  const row = canadaZoneOption(zone);
  if (!row) return String(zone || "").trim();
  const name = (locale === "fr" ? row.fr : row.en).split(" – ")[0];
  return `${name} (${locale === "fr" ? row.abbrFr : row.abbrEn})`;
}

/** Full picker name: "Central – Winnipeg". */
export function timeZoneName(zone: string | null | undefined, locale: "en" | "fr"): string {
  const row = canadaZoneOption(zone);
  if (!row) return String(zone || "").trim();
  return locale === "fr" ? row.fr : row.en;
}

/**
 * "Nov 29, 2026, 4:15 p.m. CT" in the viewer's zone. Winnipeg, Vancouver and
 * Edmonton use the permanent-time labels (never CDT/PDT/MDT after Nov 1 2026).
 * No zone: the device clock, without a label. Empty for a bad date.
 */
export function formatInViewerZone(
  value: string | number | Date | null | undefined,
  zone: string | null | undefined,
  locale: "en" | "fr",
  opts: { date?: boolean } = {},
): string {
  if (value == null || value === "") return "";
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const timeZone = isValidTimeZone(zone) ? zone.trim() : undefined;
  const withDate = opts.date !== false;
  try {
    const parts = new Intl.DateTimeFormat(intlLocale(locale), {
      ...(withDate ? { year: "numeric", month: "short", day: "numeric" } : {}),
      hour: "numeric",
      minute: "2-digit",
      ...(timeZone ? { timeZone, timeZoneName: "short" } : {}),
    }).formatToParts(date);
    const label = timeZone ? govZoneLabel(timeZone, date, locale) : null;
    return parts
      .map((part) => (part.type === "timeZoneName" && label ? label : part.value))
      .join("")
      .replace(/[\u202f\u00a0]/g, " ");
  } catch {
    return date.toISOString();
  }
}
