import type { Locale } from "./types";

/**
 * Top 10 languages in Canada (Statistics Canada, 2021 — mother tongue), then the
 * 22 scheduled languages of India (Punjabi is already above). Each `native`
 * label is written in the language's own script.
 *
 * `bcp47` is the page tag (`<html lang>`, which picks the CSS font stack).
 * `intl`, when set, is the tag used for dates and numbers instead; see intlTag.
 */
export const LANGUAGES: readonly {
  code: Locale;
  native: string;
  nameEn: string;
  bcp47: string;
  rtl?: boolean;
  intl?: string;
}[] = [
  { code: "en", native: "English", nameEn: "English", bcp47: "en-CA" },
  { code: "fr", native: "Français", nameEn: "French", bcp47: "fr-CA" },
  { code: "zh", native: "普通话/中文(简体)", nameEn: "Mandarin", bcp47: "zh-Hans-CA" },
  { code: "yue", native: "粵語/中文(繁體)", nameEn: "Cantonese", bcp47: "zh-HK" },
  { code: "pa", native: "ਪੰਜਾਬੀ", nameEn: "Punjabi", bcp47: "pa-Guru-CA" },
  { code: "es", native: "Español", nameEn: "Spanish", bcp47: "es-CA" },
  { code: "ar", native: "العربية", nameEn: "Arabic", bcp47: "ar", rtl: true },
  { code: "tl", native: "Tagalog", nameEn: "Tagalog", bcp47: "fil-CA" },
  { code: "it", native: "Italiano", nameEn: "Italian", bcp47: "it-CA" },
  { code: "de", native: "Deutsch", nameEn: "German", bcp47: "de-CA" },
  { code: "hi", native: "हिन्दी", nameEn: "Hindi", bcp47: "hi-CA" },
  { code: "bn", native: "বাংলা", nameEn: "Bengali", bcp47: "bn-CA" },
  { code: "te", native: "తెలుగు", nameEn: "Telugu", bcp47: "te-CA" },
  { code: "mr", native: "मराठी", nameEn: "Marathi", bcp47: "mr-CA" },
  { code: "ta", native: "தமிழ்", nameEn: "Tamil", bcp47: "ta-CA" },
  { code: "ur", native: "اردو", nameEn: "Urdu", bcp47: "ur-CA", rtl: true },
  { code: "gu", native: "ગુજરાતી", nameEn: "Gujarati", bcp47: "gu-CA" },
  { code: "kn", native: "ಕನ್ನಡ", nameEn: "Kannada", bcp47: "kn-CA" },
  { code: "ml", native: "മലയാളം", nameEn: "Malayalam", bcp47: "ml-CA" },
  { code: "or", native: "ଓଡ଼ିଆ", nameEn: "Odia", bcp47: "or-CA" },
  { code: "as", native: "অসমীয়া", nameEn: "Assamese", bcp47: "as-CA" },
  // Bodo spells its own name with a tone apostrophe (CLDR: बर’).
  { code: "brx", native: "बर’", nameEn: "Bodo", bcp47: "brx-CA" },
  { code: "doi", native: "डोगरी", nameEn: "Dogri", bcp47: "doi-CA" },
  { code: "ks", native: "کٲشُر", nameEn: "Kashmiri", bcp47: "ks-CA", rtl: true },
  { code: "kok", native: "कोंकणी", nameEn: "Konkani", bcp47: "kok-CA" },
  { code: "mai", native: "मैथिली", nameEn: "Maithili", bcp47: "mai-CA" },
  // UI text is Meetei Mayek. CLDR's only Manipuri data is Bengali-script, so
  // dates and numbers use Canadian English rather than mixing two scripts.
  { code: "mni", native: "ꯃꯤꯇꯩꯂꯣꯟ", nameEn: "Manipuri", bcp47: "mni-CA", intl: "en-CA" },
  { code: "ne", native: "नेपाली", nameEn: "Nepali", bcp47: "ne-CA" },
  { code: "sa", native: "संस्कृतम्", nameEn: "Sanskrit", bcp47: "sa-CA" },
  { code: "sat", native: "ᱥᱟᱱᱛᱟᱲᱤ", nameEn: "Santali", bcp47: "sat-CA" },
  { code: "sd", native: "سنڌي", nameEn: "Sindhi", bcp47: "sd-CA", rtl: true },
];

/** Official languages, the other eight mother tongues, and shipped Indian languages offered in the picker. Missing strings stay English. */
export const SHIPPED_LOCALES = ["en", "fr", "zh", "yue", "pa", "es", "ar", "tl", "it", "de", "hi"] as const;
export type ShippedLocale = (typeof SHIPPED_LOCALES)[number];

/**
 * Registered (name, script, direction, fonts) but not offered yet. A language
 * moves to SHIPPED_LOCALES and EXTRA_LOCALES only when its pack in
 * src/lib/i18n/<code>.json covers every English key; until then a saved or
 * linked code stays English, the same as any unknown code.
 */
export const PENDING_LOCALES = [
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
export type PendingLocale = (typeof PENDING_LOCALES)[number];

export function isShippedLocale(code: string | null | undefined): code is ShippedLocale {
  return (SHIPPED_LOCALES as readonly string[]).includes(code ?? "");
}

/**
 * Parse a saved language code. Unknown values stay English.
 * Location and the browser Accept-Language header are not read here.
 */
export function localeFromPreference(saved: string | null | undefined): ShippedLocale {
  return isShippedLocale(saved) ? saved : "en";
}

export function shippedLanguages() {
  return LANGUAGES.filter((lang) => isShippedLocale(lang.code));
}

/** The shipped locale whose page tag is `tag` (as written to `<html lang>`), or null. */
export function localeFromTag(tag: string | null | undefined): ShippedLocale | null {
  const want = String(tag || "").trim().toLowerCase();
  if (!want) return null;
  const hit = LANGUAGES.find((lang) => lang.bcp47.toLowerCase() === want);
  return hit && isShippedLocale(hit.code) ? hit.code : null;
}

export function languageMeta(code: Locale) {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

export function localeTag(code: Locale) {
  return languageMeta(code).bcp47;
}

/** Dates and numbers fall back to Canadian English when a runtime has no data for the tag. */
const INTL_FALLBACK = "en-CA";
const intlCache = new Map<Locale, string>();

/**
 * Tag for Intl date and number formatting. Several of the newer CLDR locales
 * (Bodo, Dogri, Santali, Kashmiri, Sindhi, ...) are missing from some browser
 * ICU builds; there Intl would silently use the device language, so check
 * support and use Canadian English instead. English stays en-CA.
 */
export function intlTag(code: Locale) {
  const cached = intlCache.get(code);
  if (cached) return cached;
  const meta = languageMeta(code);
  let tag = meta.intl ?? meta.bcp47;
  try {
    if (!Intl.DateTimeFormat.supportedLocalesOf([tag]).length || !Intl.NumberFormat.supportedLocalesOf([tag]).length) {
      tag = INTL_FALLBACK;
    }
  } catch {
    tag = INTL_FALLBACK;
  }
  intlCache.set(code, tag);
  return tag;
}

export function isRtl(code: Locale) {
  return Boolean(languageMeta(code).rtl);
}

export function applyDocumentLocale(code: Locale) {
  if (typeof document === "undefined") return;
  const meta = languageMeta(code);
  document.documentElement.lang = meta.bcp47;
  document.documentElement.dir = meta.rtl ? "rtl" : "ltr";
}
