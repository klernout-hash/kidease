/**
 * /legal/<country>/<doc> decisions and the page model. Pure, so the routing
 * table and the "no Canadian copy on an Indian page" rule are unit-tested.
 *
 * Every string on a country's legal page comes from THAT country's pack.
 */
import type { LegalDoc } from "../legal-copy";
import { CA_PACK } from "./packs/ca.ts";
import { IN_PACK } from "./packs/in.ts";
import type { CountryPack, PackUi } from "./packs/types.ts";
import { officerPublishable } from "./launch.ts";
import { countryCode, getJurisdiction } from "./registry.ts";
import type { AvailableCountries } from "./resolve.ts";
import { LEGAL_DOC_KINDS, type CountryCode, type LegalDocKind, type LegalLocale, type OfficerContact } from "./types.ts";

export const COUNTRY_PACKS: Readonly<Record<CountryCode, CountryPack>> = { CA: CA_PACK, IN: IN_PACK };

export function isLegalDocKind(value: unknown): value is LegalDocKind {
  return typeof value === "string" && (LEGAL_DOC_KINDS as readonly string[]).includes(value);
}

/** Canonical URL for a country's legal doc. Canada keeps /terms, /privacy, /cookies. */
export function legalPath(country: CountryCode, kind: LegalDocKind): string | null {
  const j = getJurisdiction(country);
  if (!j.legalDocs[kind]) return null;
  return j.legacyPaths[kind] ?? `/legal/${country.toLowerCase()}/${kind}`;
}

/** The pack language to show. Unsupported languages fall back to English with a note. */
export function legalLocaleFor(country: CountryCode, requested?: string | null): { locale: LegalLocale; fellBack: boolean } {
  const j = getJurisdiction(country);
  const want = String(requested ?? "en").trim().toLowerCase().split("-")[0] as LegalLocale;
  if ((j.legalLocales as string[]).includes(want)) return { locale: want, fellBack: false };
  return { locale: "en", fellBack: want !== "en" };
}

export type LegalRouteDecision =
  | { kind: "redirect"; to: string; status: 301 | 302 }
  | { kind: "not-found" }
  | { kind: "unavailable"; country: CountryCode; doc: LegalDocKind }
  | { kind: "render"; country: CountryCode; doc: LegalDocKind; canonical: string };

/**
 * Routing table for /legal/<country>/<doc>.
 * - Unknown country or doc, or a country whose flag is off: 404 (Canada never 404s).
 * - Canada with only Canada switched on: 301 to the existing /terms etc. (production today).
 * - Canada with another country on: render the same Canadian doc, canonical /terms.
 * - India cookies: folded into the privacy notice (#cookies).
 * - India grievance: "unavailable" until the Grievance Officer is filled.
 */
export function decideLegalRoute(input: { country: string; doc: string; available: AvailableCountries }): LegalRouteDecision {
  const country = countryCode(input.country);
  if (!country || !isLegalDocKind(input.doc)) return { kind: "not-found" };
  const doc = input.doc;
  const j = getJurisdiction(country);
  if (!input.available.includes(country)) return { kind: "not-found" };
  if (country === "IN" && doc === "cookies") return { kind: "redirect", to: "/legal/in/privacy#cookies", status: 301 };
  const path = legalPath(country, doc);
  if (!path) {
    if (country === "CA" && doc === "grievance") return { kind: "redirect", to: "/privacy", status: 301 };
    return { kind: "not-found" };
  }
  const legacy = j.legacyPaths[doc];
  if (legacy && input.available.length <= 1) return { kind: "redirect", to: legacy, status: 301 };
  if (doc === "grievance" && !grievancePublishable(country)) return { kind: "unavailable", country, doc };
  return { kind: "render", country, doc, canonical: path };
}

export function grievanceOfficer(country: CountryCode): OfficerContact | null {
  return getJurisdiction(country).officers.find((o) => o.role === "grievance-officer") ?? null;
}

export function grievancePublishable(country: CountryCode): boolean {
  const o = grievanceOfficer(country);
  return Boolean(o && officerPublishable(o));
}

export type LegalPageModel = {
  country: CountryCode;
  doc: LegalDocKind;
  locale: LegalLocale;
  legalDoc: LegalDoc;
  ui: PackUi;
  draft: boolean;
  /** "You're viewing the India terms" */
  viewingLine: string;
  termsForUsers: string;
  contractingLine: string;
  fallbackNote: string | null;
  /** Officer rows, or a single "to be published" row when placeholders remain. */
  officerRows: { label: string; value: string }[];
  /** Other docs of the same country. */
  siblings: { kind: LegalDocKind; label: string; path: string }[];
  locales: LegalLocale[];
};

function fill(template: string, key: string, value: string): string {
  return template.split(`{${key}}`).join(value);
}

function officerRows(country: CountryCode, ui: PackUi): { label: string; value: string }[] {
  const o = grievanceOfficer(country);
  if (!o) return [];
  if (!officerPublishable(o)) return [{ label: ui.officerLabels.name, value: ui.officerPending }];
  const rows = [
    { label: ui.officerLabels.name, value: o.name },
    { label: ui.officerLabels.email, value: o.email },
    { label: ui.officerLabels.address, value: o.address },
    { label: ui.officerLabels.phone, value: o.phone },
  ].filter((r) => r.value.trim());
  if (o.ackHours !== null) rows.push({ label: ui.officerLabels.ack, value: fill(ui.hours, "n", String(o.ackHours)) });
  if (o.resolveDays !== null) rows.push({ label: ui.officerLabels.resolve, value: fill(ui.days, "n", String(o.resolveDays)) });
  return rows;
}

export function legalPageModel(input: { country: CountryCode; doc: LegalDocKind; requestedLocale?: string | null }): LegalPageModel | null {
  const j = getJurisdiction(input.country);
  const key = j.legalDocs[input.doc];
  if (!key) return null;
  const pack = COUNTRY_PACKS[input.country];
  const entry = pack.docs[key];
  if (!entry) return null;
  const { locale, fellBack } = legalLocaleFor(input.country, input.requestedLocale);
  const ui = pack.ui[locale] ?? pack.ui.en;
  const legalDoc = entry[locale] ?? entry.en;
  const siblings = LEGAL_DOC_KINDS.flatMap((kind) => {
    const path = legalPath(input.country, kind);
    if (!path || kind === input.doc) return [];
    if (kind === "grievance" && !grievancePublishable(input.country)) return [];
    return [{ kind, label: ui.docName[kind], path }];
  });
  return {
    country: input.country,
    doc: input.doc,
    locale,
    legalDoc,
    ui,
    draft: j.draft,
    viewingLine: fill(ui.viewing, "doc", ui.docName[input.doc]),
    termsForUsers: ui.termsForUsers,
    contractingLine: j.contractingEntity.line[locale] ?? j.contractingEntity.line.en,
    fallbackNote: fellBack ? (j.localeFallbackNote[locale] ?? j.localeFallbackNote.en) : null,
    officerRows: input.country === "IN" ? officerRows(input.country, ui) : [],
    siblings,
    locales: j.legalLocales,
  };
}

/** Every string a legal page model renders. Used by the separation test. */
export function modelStrings(model: LegalPageModel): string[] {
  const d = model.legalDoc;
  const out = [
    d.kicker,
    d.title,
    d.updated,
    ...d.intro,
    d.contactLead,
    d.disclaimer,
    ...(d.storeItems ?? []),
    ...(d.storeLabel ? [d.storeLabel] : []),
    model.viewingLine,
    model.termsForUsers,
    model.contractingLine,
    model.ui.change,
    model.ui.chooseCountry,
    model.ui.draftBanner,
    ...(model.fallbackNote ? [model.fallbackNote] : []),
    ...model.officerRows.flatMap((r) => [r.label, r.value]),
    ...model.siblings.map((s) => s.label),
  ];
  for (const s of d.sections) {
    out.push(s.title);
    for (const b of s.blocks) {
      if (b.type === "p") out.push(b.text);
      else if (b.type === "ul") out.push(...b.items);
      else if (b.type === "table") out.push(...b.headers, ...b.rows.flat(), ...(b.caption ? [b.caption] : []));
      else if (b.type === "processors") out.push(...b.items.flatMap((i) => [i.name, i.purpose]));
      else if (b.type === "link") out.push(b.label);
    }
  }
  return out.filter((s) => typeof s === "string" && s.trim().length > 0);
}

/** UI line for a listing/booking in `country`, in that country's pack. */
export function marketUi(country: CountryCode, requestedLocale?: string | null): PackUi {
  const { locale } = legalLocaleFor(country, requestedLocale);
  const pack = COUNTRY_PACKS[country];
  return pack.ui[locale] ?? pack.ui.en;
}

export function chargedInLine(country: CountryCode, currency: string, requestedLocale?: string | null): string {
  return fill(marketUi(country, requestedLocale).chargedIn, "currency", currency);
}
