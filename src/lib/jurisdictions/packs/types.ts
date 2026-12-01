import type { LegalDoc } from "../../legal-copy";
import type { CountryCode, LegalDocKind, LegalLocale } from "../types.ts";

/** Every visible string a country's legal pages, chips and notices use. One set per country. */
export type PackUi = {
  docName: Record<LegalDocKind, string>;
  /** "{doc}" is replaced with docName. */
  viewing: string;
  change: string;
  chooseCountry: string;
  termsForUsers: string;
  /** Empty for a reviewed pack. */
  draftBanner: string;
  marketChip: string;
  bookingGoverned: string;
  /** "{currency}" is replaced. */
  chargedIn: string;
  grievanceUnavailableTitle: string;
  grievanceUnavailableBody: string;
  officerLabels: { name: string; email: string; address: string; phone: string; ack: string; resolve: string };
  officerPending: string;
  hours: string;
  days: string;
  languageLabel: string;
  emailFooter: string;
  backToPrivacy: string;
};

export type CountryPack = {
  country: CountryCode;
  /** Keyed by the registry's legalDocs values. */
  docs: Record<string, Partial<Record<LegalLocale, LegalDoc>> & { en: LegalDoc }>;
  ui: Partial<Record<LegalLocale, PackUi>> & { en: PackUi };
};
