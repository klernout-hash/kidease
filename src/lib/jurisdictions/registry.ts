/**
 * The one country registry. Add a country here, then follow
 * docs/jurisdictions.md. Pure: Node tests load this file directly.
 *
 * Canada mirrors what the live Canadian legal pages already say. Nothing
 * here changes Canadian copy; the Canadian pack points at the existing docs.
 * India is a DRAFT behind FEATURE_JURISDICTION_IN (default off).
 */
import { JURISDICTIONS as CA_PROVINCES } from "../province-registry.ts";
import {
  COUNTRY_CODES,
  TODO_OWNER,
  type CountryCode,
  type CountryJurisdiction,
  type Subdivision,
} from "./types.ts";

const CA_SUBDIVISIONS: Subdivision[] = CA_PROVINCES.map((p) => ({
  code: p.code,
  name: { en: p.nameEn, fr: p.nameFr },
  childcareRegistryUrl: p.registryUrl,
  ...(p.code === "QC"
    ? {
        // Quebec private-sector Act (as amended by Law 25): consent for a minor under 14 is given by a parent or tutor.
        childUnderAgeOverride: 14,
        notes: "Law 25: French by default for Quebec visitors; CAI is the regulator; under-14 consent by parent or tutor.",
      }
    : {}),
}));

/** ISO 3166-2:IN codes (28 states, 8 union territories). Childcare rules not sourced yet. */
const IN_STATES: [string, string, string][] = [
  ["AN", "Andaman and Nicobar Islands", "अंडमान और निकोबार द्वीपसमूह"],
  ["AP", "Andhra Pradesh", "आंध्र प्रदेश"],
  ["AR", "Arunachal Pradesh", "अरुणाचल प्रदेश"],
  ["AS", "Assam", "असम"],
  ["BR", "Bihar", "बिहार"],
  ["CH", "Chandigarh", "चंडीगढ़"],
  ["CG", "Chhattisgarh", "छत्तीसगढ़"],
  ["DH", "Dadra and Nagar Haveli and Daman and Diu", "दादरा और नगर हवेली और दमन और दीव"],
  ["DL", "Delhi", "दिल्ली"],
  ["GA", "Goa", "गोवा"],
  ["GJ", "Gujarat", "गुजरात"],
  ["HR", "Haryana", "हरियाणा"],
  ["HP", "Himachal Pradesh", "हिमाचल प्रदेश"],
  ["JK", "Jammu and Kashmir", "जम्मू और कश्मीर"],
  ["JH", "Jharkhand", "झारखंड"],
  ["KA", "Karnataka", "कर्नाटक"],
  ["KL", "Kerala", "केरल"],
  ["LA", "Ladakh", "लद्दाख"],
  ["LD", "Lakshadweep", "लक्षद्वीप"],
  ["MP", "Madhya Pradesh", "मध्य प्रदेश"],
  ["MH", "Maharashtra", "महाराष्ट्र"],
  ["MN", "Manipur", "मणिपुर"],
  ["ML", "Meghalaya", "मेघालय"],
  ["MZ", "Mizoram", "मिज़ोरम"],
  ["NL", "Nagaland", "नागालैंड"],
  ["OD", "Odisha", "ओडिशा"],
  ["PY", "Puducherry", "पुडुचेरी"],
  ["PB", "Punjab", "पंजाब"],
  ["RJ", "Rajasthan", "राजस्थान"],
  ["SK", "Sikkim", "सिक्किम"],
  ["TN", "Tamil Nadu", "तमिलनाडु"],
  ["TS", "Telangana", "तेलंगाना"],
  ["TR", "Tripura", "त्रिपुरा"],
  ["UP", "Uttar Pradesh", "उत्तर प्रदेश"],
  ["UK", "Uttarakhand", "उत्तराखंड"],
  ["WB", "West Bengal", "पश्चिम बंगाल"],
];

/** Older or alternate state codes seen in geo headers. */
export const SUBDIVISION_ALIASES: Record<CountryCode, Record<string, string>> = {
  CA: { QUEBEC: "QC", "QUÉBEC": "QC" },
  IN: { TG: "TS", CT: "CG", OR: "OD", UT: "UK", DD: "DH", DN: "DH" },
};

export const CANADA: CountryJurisdiction = {
  code: "CA",
  name: { en: "Canada", fr: "Canada" },
  flag: null,
  launch: true,
  draft: false,
  domains: ["kidease.ca", "www.kidease.ca"],
  legalLocales: ["en", "fr"],
  localeFallbackNote: {
    en: "These terms are available in English and French. Other languages show the English text.",
    fr: "Ces conditions sont offertes en français et en anglais. Les autres langues affichent le texte anglais.",
  },
  contractingEntity: {
    legalName: "10037493 Manitoba Ltd.",
    line: {
      en: "Terms for users in Canada. You contract with 10037493 Manitoba Ltd. (operating as KidEase).",
      fr: "Conditions pour les utilisateurs au Canada. Votre contrat est avec 10037493 Manitoba Ltd. (faisant affaire sous le nom KidEase).",
    },
  },
  governingLaw: {
    en: "The laws of Manitoba and of Canada; consumers keep the protection of the laws of their province (including Quebec).",
    fr: "Les lois du Manitoba et du Canada; les consommateurs conservent la protection des lois de leur province (y compris le Québec).",
  },
  legalDocs: { terms: "ca.terms", privacy: "ca.privacy", cookies: "ca.cookies" },
  legacyPaths: { terms: "/terms", privacy: "/privacy", cookies: "/cookies" },
  childData: {
    childUnderAge: null,
    accountMinAge: 18,
    consentMechanism: "parental-consent",
    basis:
      "PIPEDA meaningful consent: a guardian or centre enters child information (no national statutory age). Quebec: a parent or tutor consents for a minor under 14.",
    childRecordAnalytics: "coarse-buckets",
    trackingOnChildSurfaces: true,
    adsNearChildData: false,
    targetedAdsToChildren: false,
  },
  officers: [
    {
      role: "privacy-officer",
      basis: "PIPEDA Principle 4.1 (accountability); Quebec Law 25 person in charge of protecting personal information.",
      name: "Kyle Lernout",
      email: "privacy@kidease.ca",
      address: "91 William Gibson Bay, Winnipeg, Manitoba, Canada, R2C 5L7",
      phone: "",
      ackHours: null,
      resolveDays: null,
      requiredForLaunch: true,
    },
  ],
  breachNotice: {
    notify: ["users", "regulator"],
    regulator: "Office of the Privacy Commissioner of Canada; Commission d’accès à l’information (Quebec)",
    regulatorDeadlineHours: null,
    rule: "PIPEDA: report a breach with a real risk of significant harm to the OPC and affected people as soon as feasible, and keep a breach record. Quebec: notify the CAI and affected people when there is a risk of serious injury.",
  },
  dataResidency: {
    storedIn: "Canada and the United States",
    note: "Hosts in Canada and the United States, Stripe and DocuSign, under written contracts. Quebec: privacy impact assessment before a transfer outside Quebec.",
  },
  currency: "CAD",
  payments: { processor: "stripe", available: true, note: "Stripe Connect. Live." },
  marketingConsent: {
    regime: "CASL",
    rule: "Express consent before a commercial electronic message; sender identity and a working unsubscribe in every message.",
    expressOptIn: true,
  },
  childcareRegulation: {
    pointer: "Provincial and territorial licensing registries (src/lib/province-registry.ts).",
    sourced: true,
  },
  subsidyBadges: ["mb-10-day", "pe-10-day", "nl-10-day", "cwelcc", "qc-reduced", "ten", "ten_max"],
  storeAvailability: { ios: false, android: false, note: "Phone apps: coming soon. Canada only when listed." },
  subdivisions: CA_SUBDIVISIONS,
};

export const INDIA: CountryJurisdiction = {
  code: "IN",
  name: { en: "India", hi: "भारत" },
  flag: "FEATURE_JURISDICTION_IN",
  launch: false,
  draft: true,
  domains: ["kidease.co.in", "www.kidease.co.in", "kidease.in", "www.kidease.in"],
  legalLocales: ["en", "hi"],
  localeFallbackNote: {
    en: "This notice is in English and Hindi. Other Indian languages show the English text for now.",
    hi: "यह सूचना अंग्रेज़ी और हिंदी में है। अन्य भारतीय भाषाओं में अभी अंग्रेज़ी पाठ दिखाया जाता है।",
  },
  contractingEntity: {
    // No Indian entity or partner exists yet. Kyle and counsel decide.
    legalName: TODO_OWNER,
    line: {
      en: "Terms for users in India. Contracting entity: to be confirmed before launch.",
      hi: "भारत में उपयोगकर्ताओं के लिए शर्तें। अनुबंध करने वाली इकाई: लॉन्च से पहले पुष्टि की जाएगी।",
    },
  },
  governingLaw: {
    en: "The laws of India. Courts: to be confirmed by Indian counsel.",
    hi: "भारत के कानून। न्यायालय: भारतीय वकील द्वारा पुष्टि की जाएगी।",
  },
  legalDocs: { terms: "in.terms", privacy: "in.privacy", grievance: "in.grievance" },
  legacyPaths: {},
  childData: {
    childUnderAge: 18,
    accountMinAge: 18,
    consentMechanism: "verifiable-parental-consent",
    basis:
      "DPDP Act 2023 s. 9 and DPDP Rules 2025: verifiable consent of a parent or lawful guardian before processing a child's (under 18) data; no tracking, behavioural monitoring or targeted advertising directed at children.",
    childRecordAnalytics: "off",
    trackingOnChildSurfaces: false,
    adsNearChildData: false,
    targetedAdsToChildren: false,
  },
  officers: [
    {
      role: "grievance-officer",
      basis: "IT (Intermediary Guidelines and Digital Media Ethics Code) Rules 2021, rule 3(2); DPDP Act 2023 s. 8(10) and s. 13.",
      name: TODO_OWNER,
      email: TODO_OWNER,
      address: TODO_OWNER,
      phone: TODO_OWNER,
      ackHours: 24,
      resolveDays: 15,
      requiredForLaunch: true,
    },
  ],
  breachNotice: {
    notify: ["users", "regulator"],
    regulator: "Data Protection Board of India",
    regulatorDeadlineHours: 72,
    rule: "DPDP Act s. 8(6) and DPDP Rules 2025: tell each affected user and the Data Protection Board without delay, and send the Board a detailed report within 72 hours. Counsel to confirm.",
  },
  dataResidency: {
    storedIn: "United States",
    note: "Data is stored in the United States (DPDP Act s. 16 allows transfer except to countries the Government restricts). Counsel to confirm.",
  },
  currency: "INR",
  payments: { processor: "razorpay", available: false, note: "Razorpay is not built. Checkout is not offered in India." },
  marketingConsent: {
    regime: "DPDP",
    rule: "Free, specific, informed and unambiguous consent for each purpose (DPDP s. 6), withdrawable as easily as given. Counsel to confirm telecom (TCCCPR) rules for SMS.",
    expressOptIn: true,
  },
  childcareRegulation: {
    pointer:
      "PLACEHOLDER: national crèche guidelines (Ministry of Women and Child Development) plus each state's rules. Counsel to confirm the current instruments and links.",
    sourced: false,
  },
  subsidyBadges: [],
  storeAvailability: { ios: false, android: false, note: "Not listed in India." },
  subdivisions: IN_STATES.map(([code, en, hi]) => ({ code, name: { en, hi }, childcareRegistryUrl: null })),
};

export const JURISDICTION_REGISTRY: Readonly<Record<CountryCode, CountryJurisdiction>> = {
  CA: CANADA,
  IN: INDIA,
};

/** Canada is the fallback everywhere. */
export const DEFAULT_COUNTRY: CountryCode = "CA";

export function isCountryCode(value: unknown): value is CountryCode {
  return typeof value === "string" && (COUNTRY_CODES as readonly string[]).includes(value);
}

/** "in", " IN ", "ind"? Only exact ISO alpha-2 codes are accepted. */
export function countryCode(value: unknown): CountryCode | null {
  const v = String(value ?? "").trim().toUpperCase();
  return isCountryCode(v) ? v : null;
}

export function getJurisdiction(code: CountryCode): CountryJurisdiction {
  return JURISDICTION_REGISTRY[code];
}

export function listJurisdictions(): CountryJurisdiction[] {
  return COUNTRY_CODES.map((c) => JURISDICTION_REGISTRY[c]);
}

export function subdivisionCode(country: CountryCode, raw: unknown): string | null {
  let v = String(raw ?? "").trim().toUpperCase();
  if (!v) return null;
  if (v.includes("-")) v = v.split("-").pop() || v;
  v = SUBDIVISION_ALIASES[country][v] ?? v;
  const j = JURISDICTION_REGISTRY[country];
  const hit = j.subdivisions.find((s) => s.code === v || s.name.en.toUpperCase() === v);
  return hit ? hit.code : null;
}

export function getSubdivision(country: CountryCode, raw: unknown): Subdivision | null {
  const code = subdivisionCode(country, raw);
  return code ? (JURISDICTION_REGISTRY[country].subdivisions.find((s) => s.code === code) ?? null) : null;
}
