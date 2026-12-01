/**
 * Country jurisdiction model. Pure types: no imports, safe in Node tests.
 *
 * One app, one account (the Airbnb pattern). Language and currency are
 * separate settings. A jurisdiction is the set of laws that apply:
 * - to a USER: their country of residence (see resolve.ts),
 * - to a LISTING, booking or payment: the listing's country.
 *
 * Never invent a legal fact here. Unknown owner facts use TODO_OWNER and
 * block launch (launch.ts). Unknown law points say "counsel to confirm".
 */

/** Marks an owner-supplied fact that is not known yet. Never rendered publicly. */
export const TODO_OWNER = "TODO_OWNER" as const;
export type OwnerFact = string;

export const COUNTRY_CODES = ["CA", "IN"] as const;
export type CountryCode = (typeof COUNTRY_CODES)[number];

export const LEGAL_DOC_KINDS = ["terms", "privacy", "cookies", "grievance"] as const;
export type LegalDocKind = (typeof LEGAL_DOC_KINDS)[number];

/** Languages a country's legal pack is written in. */
export type LegalLocale = "en" | "fr" | "hi";

export type Localized = Partial<Record<LegalLocale, string>> & { en: string };

export type OfficerRole = "privacy-officer" | "grievance-officer";

export type OfficerContact = {
  role: OfficerRole;
  /** Statute or rule that requires this contact. */
  basis: string;
  name: OwnerFact;
  email: OwnerFact;
  /** Postal address. TODO_OWNER until supplied. Empty means "not required here". */
  address: OwnerFact;
  phone: OwnerFact;
  /** Hours to acknowledge a complaint, when a rule sets one. */
  ackHours: number | null;
  /** Days to resolve a complaint, when a rule sets one. */
  resolveDays: number | null;
  /** Must be filled before this country can launch. */
  requiredForLaunch: boolean;
};

export type ChildConsentMechanism = "parental-consent" | "verifiable-parental-consent";

export type ChildDataModel = {
  /** Below this age a child counts as a child for data law. null = no single national age. */
  childUnderAge: number | null;
  /** Accounts are opened by adults only. */
  accountMinAge: number;
  consentMechanism: ChildConsentMechanism;
  /** Plain-words basis, with the statute. */
  basis: string;
  /** Analytics on child records: coarse counts (today's Canada) or none at all. */
  childRecordAnalytics: "coarse-buckets" | "off";
  /** Session replay or behavioural tracking on screens that show child records. */
  trackingOnChildSurfaces: boolean;
  /** Any ad or paid slot near child data. */
  adsNearChildData: boolean;
  /** Targeted advertising directed at children. */
  targetedAdsToChildren: boolean;
};

export type BreachNoticeRule = {
  notify: ("users" | "regulator")[];
  regulator: string;
  /** Hours to send the detailed report to the regulator. null = "as soon as feasible". */
  regulatorDeadlineHours: number | null;
  rule: string;
};

export type PaymentRail = {
  processor: "stripe" | "razorpay";
  /** False = not built. Checkout is never offered when false. */
  available: boolean;
  note: string;
};

export type MarketingConsentRule = {
  regime: "CASL" | "DPDP";
  rule: string;
  /** Express opt-in before any commercial message. */
  expressOptIn: boolean;
};

export type Subdivision = {
  code: string;
  name: Localized;
  /** Official childcare registry or rules page. null = not sourced yet. */
  childcareRegistryUrl: string | null;
  /** Children's-data override for this subdivision (e.g. Quebec under 14). */
  childUnderAgeOverride?: number | null;
  notes?: string;
};

export type StoreAvailability = { ios: boolean; android: boolean; note: string };

export type CountryJurisdiction = {
  code: CountryCode;
  name: Localized;
  /** Product flag that must be on before anyone sees this country. null = always on. */
  flag: "FEATURE_JURISDICTION_IN" | null;
  /** Launch gate. A launched country must have no TODO_OWNER and no draft legal text. */
  launch: boolean;
  /** Legal text not yet reviewed by local counsel. Shown on every page of the pack. */
  draft: boolean;
  /** Host names that imply this country when nothing better is known. */
  domains: string[];
  legalLocales: LegalLocale[];
  /** Shown when a visitor picks a language the pack is not written in. */
  localeFallbackNote: Localized;
  /** "Terms for users in <country>": who you contract with. */
  contractingEntity: { legalName: OwnerFact; line: Localized };
  governingLaw: Localized;
  /** Keys into legal-packs.ts. A missing kind means the page does not exist here. */
  legalDocs: Partial<Record<LegalDocKind, string>>;
  /** Existing URLs that stay canonical for this country (Canada keeps /terms etc.). */
  legacyPaths: Partial<Record<LegalDocKind, string>>;
  childData: ChildDataModel;
  officers: OfficerContact[];
  breachNotice: BreachNoticeRule;
  dataResidency: { storedIn: string; note: string };
  currency: "CAD" | "INR";
  payments: PaymentRail;
  marketingConsent: MarketingConsentRule;
  /** Where the childcare rules live. */
  childcareRegulation: { pointer: string; sourced: boolean };
  /** Fee or subsidy badge families allowed on listings in this country. */
  subsidyBadges: readonly string[];
  storeAvailability: StoreAvailability;
  subdivisions: Subdivision[];
};

export type Jurisdiction = CountryJurisdiction;
