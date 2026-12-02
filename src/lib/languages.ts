import type { Locale } from "./types";

/**
 * Top 10 languages in Canada (Statistics Canada, 2021 — mother tongue), then the
 * Indian languages. Each `native` label is written in the language's own script.
 */
export const LANGUAGES: readonly {
  code: Locale;
  native: string;
  nameEn: string;
  bcp47: string;
  rtl?: boolean;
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
];

/** Official languages plus the other eight mother tongues offered in the picker. Missing strings stay English. */
export const SHIPPED_LOCALES = ["en", "fr", "zh", "yue", "pa", "es", "ar", "tl", "it", "de"] as const;
export type ShippedLocale = (typeof SHIPPED_LOCALES)[number];

/**
 * Registered (name, script, direction, fonts) but not offered yet. A language
 * moves to SHIPPED_LOCALES and EXTRA_LOCALES only when its pack in
 * src/lib/i18n/<code>.json covers every English key; until then a saved or
 * linked code stays English, the same as any unknown code.
 */
export const PENDING_LOCALES = ["hi", "bn", "te", "mr", "ta", "ur", "gu", "kn", "ml", "or"] as const;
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

export function languageMeta(code: Locale) {
  return LANGUAGES.find((l) => l.code === code) ?? LANGUAGES[0];
}

export function localeTag(code: Locale) {
  return languageMeta(code).bcp47;
}

export function isRtl(code: Locale) {
  return Boolean(languageMeta(code).rtl);
}

export function applyDocumentLocale(code: Locale) {
  if (typeof document === "undefined") return;
  // A /fr document URL is French, whatever language is saved on this device.
  const path = typeof location === "undefined" ? "" : location.pathname;
  const meta = languageMeta(path === "/fr" || path.startsWith("/fr/") ? "fr" : code);
  document.documentElement.lang = meta.bcp47;
  document.documentElement.dir = meta.rtl ? "rtl" : "ltr";
}

/**
 * The Intl locale for dates, numbers and money in the active language:
 * fr-CA, en-CA, or the pack's language with the Canadian region (de-CA …),
 * so "Dec 1" and "$10" follow the language on screen.
 */
export function intlLocale(code: string | null | undefined): string {
  if (code === "fr") return "fr-CA";
  if (!code || code === "en") return "en-CA";
  const meta = LANGUAGES.find((l) => l.code === code);
  if (!meta) return "en-CA";
  // Cantonese is written in Traditional characters; Arabic keeps Western digits like the rest of the app.
  if (code === "yue") return "zh-Hant-CA";
  if (code === "ar") return "ar-CA-u-nu-latn";
  return meta.bcp47.includes("-CA") ? meta.bcp47 : `${meta.bcp47}-CA`;
}
