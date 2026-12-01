/**
 * Email/SMS footer by RECIPIENT market. Canada returns null so the existing
 * CASL footer in email-layout.ts renders byte for byte as today.
 * Other markets use their own pack's footer line and never the CASL lines.
 */
import { IN_PACK } from "./packs/in.ts";
import { countryCode } from "./registry.ts";

export type MarketFooter = { lines: string[]; lang: string };

export function marketMailFooter(recipientCountry?: string | null, locale?: string | null): MarketFooter | null {
  const market = countryCode(recipientCountry);
  if (!market || market === "CA") return null;
  const ui = locale === "hi" ? (IN_PACK.ui.hi ?? IN_PACK.ui.en) : IN_PACK.ui.en;
  return { lines: [ui.emailFooter, ui.draftBanner].filter(Boolean), lang: locale === "hi" ? "hi-IN" : "en-IN" };
}

/** Privacy link in a message footer: the recipient market's notice. Canada keeps /privacy. */
export function marketPrivacyPath(recipientCountry?: string | null): string {
  const market = countryCode(recipientCountry);
  if (!market || market === "CA") return "/privacy";
  return `/legal/${market.toLowerCase()}/privacy`;
}
