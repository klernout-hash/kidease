import { LANGUAGES, isShippedLocale, type ShippedLocale } from "./languages.ts";
import { indianLocaleFromLanguages, shippedIndianLocales, type LocaleDecisionSource } from "./locale-geo.ts";

/**
 * First-visit "Choose your language" sheet for visitors in India.
 * No @/ imports so Node tests can load this file.
 */

/** localStorage flag: the sheet was dismissed and should not open again. */
export const LANG_SHEET_DISMISS_KEY = "kidease-lang-sheet-dismissed";

export type SheetLanguage = { code: ShippedLocale; native: string; bcp47: string; rtl: boolean };

function sheetLanguage(code: ShippedLocale): SheetLanguage {
  const meta = LANGUAGES.find((lang) => lang.code === code) ?? LANGUAGES[0];
  return { code, native: meta.native, bcp47: meta.bcp47, rtl: Boolean(meta.rtl) };
}

/**
 * English, then every shipped Indian language (in registry order), each with
 * its own-script label. `other` is the rest of the shipped list. Pending
 * languages are never listed.
 */
export function languageSheetOptions(): { primary: SheetLanguage[]; other: SheetLanguage[] } {
  const indian = new Set<string>(shippedIndianLocales());
  const primary: SheetLanguage[] = [sheetLanguage("en")];
  const other: SheetLanguage[] = [];
  for (const lang of LANGUAGES) {
    if (!isShippedLocale(lang.code) || lang.code === "en") continue;
    if (indian.has(lang.code)) primary.push(sheetLanguage(lang.code));
    else other.push(sheetLanguage(lang.code));
  }
  return { primary, other };
}

/** Open only for an India first visit: no saved language and not dismissed before. */
export function shouldShowLanguageSheet(input: {
  india: boolean;
  explicit: boolean;
  savedLocale: string | null;
  dismissed: boolean;
}): boolean {
  if (!input.india || input.explicit || input.dismissed) return false;
  return !isShippedLocale(input.savedLocale);
}

/**
 * The language to pre-select. The server's pick from Accept-Language wins;
 * when it found no Indian language, the browser's navigator.languages is
 * checked on the client. English otherwise.
 */
export function detectedSheetLocale(input: {
  hintLocale: string | null | undefined;
  hintSource: LocaleDecisionSource | null | undefined;
  navigatorLanguages?: readonly string[] | null;
}): ShippedLocale {
  if (input.hintSource === "india" && isShippedLocale(input.hintLocale)) return input.hintLocale;
  return indianLocaleFromLanguages(input.navigatorLanguages ?? []) ?? "en";
}
