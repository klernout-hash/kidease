/**
 * Some desk blocks only have English and French copy. In any other locale they
 * show English, so mark them as English, left to right. Inside an Arabic (RTL)
 * page this keeps the full stop at the end (".No hours saved" was the bug).
 */
export function englishFallbackProps(locale: string): { lang?: "en"; dir?: "ltr" } {
  return locale === "en" || locale === "fr" ? {} : { lang: "en", dir: "ltr" };
}
