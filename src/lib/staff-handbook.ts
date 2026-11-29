/**
 * HR-01 staff handbook: pure logic only. No server or database imports, so
 * Node tests and the browser can both load this file.
 * FEATURE_STAFF_HANDBOOK defaults off. Nothing here sends anything.
 *
 * Province law and licensing names are not written here as fact. They come
 * from Admin-edited template text. Until Admin confirms a value, it renders a
 * plain, generic phrase and is reported as a placeholder.
 *
 * Kyle's decisions (Nov 28, 2026):
 * - Owners and managers edit the handbook the same way. The `manager` preset
 *   has `handbook: "edit"`; an owner can lower one manager with a custom grant.
 *   Staff, lead and read-only presets stay `none`; they still read the
 *   published version because they are members.
 * - Staff read (and later sign) the handbook on their own staff page, the
 *   staff-facing "My shift" / staff desk surface. Not on `desk=employees`,
 *   which is the owner's team screen. No UI ships in this file.
 * - Archived versions and their acknowledgement records are kept
 *   HANDBOOK_RETENTION_YEARS (7) years. There is no purge job in the MVP.
 */

import { ACCESS_NOT_FOUND } from "./access-control.ts";
import { normalizeProvince, PROVINCE_CODES, type ProvinceCode } from "./curriculum/pack.ts";
import {
  allows,
  grantsForMember,
  STAFF_AREA_DENIED,
  type MemberAccess,
} from "./staff-permissions.ts";

export const HANDBOOK_FLAG = "FEATURE_STAFF_HANDBOOK";
export const HANDBOOK_STAFF_HREF = "/provider?desk=shift";

/**
 * Archived handbook versions and their acknowledgement records are kept this
 * many years after they were published or archived. Any future purge job must
 * use this value and never hard-delete earlier. The MVP has no purge job.
 */
export const HANDBOOK_RETENTION_YEARS = 7;

/**
 * Earliest date a version (or its acknowledgements) may be purged: the
 * published or archived time plus HANDBOOK_RETENTION_YEARS, in UTC.
 * Feb 29 rolls to Mar 1, so it is never shorter than 7 years.
 * Returns null for a missing or invalid date (keep the record).
 */
export function handbookRetentionUntil(
  publishedOrArchivedAt: Date | string | number | null | undefined,
): Date | null {
  if (publishedOrArchivedAt === null || publishedOrArchivedAt === undefined || publishedOrArchivedAt === "") {
    return null;
  }
  const start = new Date(publishedOrArchivedAt);
  if (Number.isNaN(start.getTime())) return null;
  const until = new Date(start.getTime());
  until.setUTCFullYear(until.getUTCFullYear() + HANDBOOK_RETENTION_YEARS);
  return until;
}

/** One section as stored in `handbook_versions.sections` (jsonb). */
export type HandbookSection = {
  key: string;
  title_en: string;
  title_fr: string;
  body_en: string;
  body_fr: string;
};

export type HandbookLanguage = "en" | "fr";
export type HandbookChangeType = "minor" | "major";
export type HandbookVersionNumber = { major: number; minor: number };

export const HANDBOOK_MAX_SECTIONS = 60;
export const HANDBOOK_TITLE_MAX = 160;
export const HANDBOOK_BODY_MAX = 20_000;

/** Fixed footer on every template and every published version. Not editable. */
export const HANDBOOK_FOOTER_KEY = "footer";
export const HANDBOOK_FOOTER_EN = "Review with your own advisor.";
export const HANDBOOK_FOOTER_FR = "Faites-le vérifier par votre conseiller.";

const SECTION_KEY = /^[a-z0-9][a-z0-9-]{0,39}$/;

function cleanText(value: unknown, max: number): string {
  if (typeof value !== "string") return "";
  return value.replace(/\r\n?/g, "\n").trim().slice(0, max);
}

/**
 * Turn client input into clean sections. Unknown fields are dropped, keys are
 * made safe and unique, and text is capped. Order is kept: it is content.
 */
export function sanitizeHandbookSections(raw: unknown): HandbookSection[] {
  const rows = Array.isArray(raw) ? raw.slice(0, HANDBOOK_MAX_SECTIONS) : [];
  const seen = new Set<string>();
  const out: HandbookSection[] = [];
  rows.forEach((row, index) => {
    const source = row && typeof row === "object" ? (row as Record<string, unknown>) : {};
    let key = typeof source.key === "string" ? source.key.trim().toLowerCase() : "";
    if (!SECTION_KEY.test(key) || seen.has(key)) key = `s-${index + 1}`;
    while (seen.has(key)) key = `${key}-x`;
    seen.add(key);
    out.push({
      key,
      title_en: cleanText(source.title_en, HANDBOOK_TITLE_MAX),
      title_fr: cleanText(source.title_fr, HANDBOOK_TITLE_MAX),
      body_en: cleanText(source.body_en, HANDBOOK_BODY_MAX),
      body_fr: cleanText(source.body_fr, HANDBOOK_BODY_MAX),
    });
  });
  return out;
}

/** JSON with object keys sorted at every level. Arrays keep their order. */
export function canonicalJson(value: unknown): string {
  if (value === null || typeof value !== "object") return JSON.stringify(value ?? null);
  if (Array.isArray(value)) return `[${value.map((item) => canonicalJson(item)).join(",")}]`;
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record)
    .filter((key) => record[key] !== undefined)
    .sort();
  return `{${keys.map((key) => `${JSON.stringify(key)}:${canonicalJson(record[key])}`).join(",")}}`;
}

/** Canonical form of the sections that the server hashes. */
export function canonicalHandbookSections(sections: unknown): string {
  return canonicalJson(sanitizeHandbookSections(sections));
}

async function sha256Hex(text: string): Promise<string> {
  const bytes = new TextEncoder().encode(text);
  const digest = await globalThis.crypto.subtle.digest("SHA-256", bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** sha256 of the canonical sections. The same content gives the same hash whatever the key order. */
export function handbookContentSha256(sections: unknown): Promise<string> {
  return sha256Hex(canonicalHandbookSections(sections));
}

export function parseHandbookChangeType(value: unknown): HandbookChangeType | null {
  return value === "minor" || value === "major" ? value : null;
}

/** First publish is 1.0. Minor is x.(y+1). Major is (x+1).0. */
export function nextHandbookVersion(
  current: HandbookVersionNumber | null | undefined,
  changeType: HandbookChangeType,
): HandbookVersionNumber {
  if (!current || current.major < 1) return { major: 1, minor: 0 };
  if (changeType === "major") return { major: current.major + 1, minor: 0 };
  return { major: current.major, minor: current.minor + 1 };
}

export function formatHandbookVersion(version: HandbookVersionNumber): string {
  return `v${version.major}.${version.minor}`;
}

/** Major changes need staff to sign again (HR-03). Minor changes do not. */
export function handbookNeedsResign(changeType: HandbookChangeType): boolean {
  return changeType === "major";
}

/**
 * What the server stores on publish. The hash is always worked out here from
 * the sections. A hash sent by the client is ignored.
 */
export async function prepareHandbookPublish(input: {
  current: HandbookVersionNumber | null;
  changeType: unknown;
  sections: unknown;
  clientSha256?: unknown;
}): Promise<
  | {
      ok: true;
      version: HandbookVersionNumber;
      label: string;
      sections: HandbookSection[];
      contentSha256: string;
      needsResign: boolean;
    }
  | { ok: false; error: "change_type" | "empty" }
> {
  const changeType = parseHandbookChangeType(input.changeType);
  if (!changeType) return { ok: false, error: "change_type" };
  const sections = withHandbookFooter(sanitizeHandbookSections(input.sections));
  if (!sections.some((row) => row.key !== HANDBOOK_FOOTER_KEY && (row.body_en || row.body_fr))) {
    return { ok: false, error: "empty" };
  }
  const version = nextHandbookVersion(input.current, changeType);
  return {
    ok: true,
    version,
    label: formatHandbookVersion(version),
    sections,
    contentSha256: await handbookContentSha256(sections),
    needsResign: input.current ? handbookNeedsResign(changeType) : true,
  };
}

/** Drop any stored footer and add the fixed one at the end. */
export function withHandbookFooter(sections: readonly HandbookSection[]): HandbookSection[] {
  return [
    ...sections.filter((row) => row.key !== HANDBOOK_FOOTER_KEY),
    {
      key: HANDBOOK_FOOTER_KEY,
      title_en: "",
      title_fr: "",
      body_en: HANDBOOK_FOOTER_EN,
      body_fr: HANDBOOK_FOOTER_FR,
    },
  ];
}

/** Languages a staff reader can switch between. Both only when every section has both. */
export function handbookLanguages(sections: readonly HandbookSection[]): HandbookLanguage[] {
  const content = sections.filter((row) => row.key !== HANDBOOK_FOOTER_KEY);
  const hasEn = content.length > 0 && content.every((row) => row.body_en.trim());
  const hasFr = content.length > 0 && content.every((row) => row.body_fr.trim());
  const out: HandbookLanguage[] = [];
  if (hasEn) out.push("en");
  if (hasFr) out.push("fr");
  return out;
}

// ---------------------------------------------------------------------------
// Diff
// ---------------------------------------------------------------------------

export type DiffLine = { type: "added" | "removed" | "unchanged"; text: string };

/** Above this many line pairs, skip the LCS table and show old lines out, new lines in. */
const DIFF_CELL_LIMIT = 250_000;

function splitLines(text: string): string[] {
  return text ? text.replace(/\r\n?/g, "\n").split("\n") : [];
}

/** Small line diff (longest common subsequence). Old text first, new text second. */
export function diffLines(before: string, after: string): DiffLine[] {
  const a = splitLines(before);
  const b = splitLines(after);
  if (a.length * b.length > DIFF_CELL_LIMIT) {
    return [
      ...a.map((text) => ({ type: "removed" as const, text })),
      ...b.map((text) => ({ type: "added" as const, text })),
    ];
  }
  const rows = a.length + 1;
  const cols = b.length + 1;
  const table = new Uint32Array(rows * cols);
  for (let i = a.length - 1; i >= 0; i -= 1) {
    for (let j = b.length - 1; j >= 0; j -= 1) {
      table[i * cols + j] =
        a[i] === b[j]
          ? table[(i + 1) * cols + j + 1] + 1
          : Math.max(table[(i + 1) * cols + j], table[i * cols + j + 1]);
    }
  }
  const out: DiffLine[] = [];
  let i = 0;
  let j = 0;
  while (i < a.length && j < b.length) {
    if (a[i] === b[j]) {
      out.push({ type: "unchanged", text: a[i] });
      i += 1;
      j += 1;
    } else if (table[(i + 1) * cols + j] >= table[i * cols + j + 1]) {
      out.push({ type: "removed", text: a[i] });
      i += 1;
    } else {
      out.push({ type: "added", text: b[j] });
      j += 1;
    }
  }
  while (i < a.length) out.push({ type: "removed", text: a[i++] });
  while (j < b.length) out.push({ type: "added", text: b[j++] });
  return out;
}

export type SectionDiff = {
  key: string;
  title: string;
  status: "added" | "removed" | "changed" | "unchanged";
  lines: DiffLine[];
};

/** Per-section compare of two versions in one language. Sections match by key. */
export function diffHandbookSections(
  before: readonly HandbookSection[],
  after: readonly HandbookSection[],
  language: HandbookLanguage,
): SectionDiff[] {
  const body = (row: HandbookSection | undefined) =>
    row ? (language === "fr" ? row.body_fr : row.body_en) : "";
  const title = (row: HandbookSection) =>
    language === "fr" ? row.title_fr || row.title_en : row.title_en || row.title_fr;
  const oldByKey = new Map(before.map((row) => [row.key, row]));
  const newKeys = new Set(after.map((row) => row.key));
  const out: SectionDiff[] = [];
  for (const row of after) {
    const old = oldByKey.get(row.key);
    const lines = diffLines(body(old), body(row));
    const titleChanged = old ? title(old) !== title(row) : false;
    const status = !old
      ? "added"
      : titleChanged || lines.some((line) => line.type !== "unchanged")
        ? "changed"
        : "unchanged";
    out.push({ key: row.key, title: title(row), status, lines });
  }
  for (const row of before) {
    if (newKeys.has(row.key)) continue;
    out.push({
      key: row.key,
      title: title(row),
      status: "removed",
      lines: diffLines(body(row), ""),
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Templates and province wording
// ---------------------------------------------------------------------------

export type WordingStatus = "confirmed" | "placeholder";

/** One Admin-editable value used in template text, e.g. {{employment_law}}. */
export type HandbookWording = { en: string; fr: string; status: WordingStatus };

/** Admin-owned row in `handbook_templates`. `province` null is the national template. */
export type HandbookTemplate = {
  kind: "handbook" | "code_of_conduct";
  province: string | null;
  sections: HandbookSection[];
  /** Admin-edited values for this row. Province rows override the national row. */
  wording?: Record<string, HandbookWording>;
  version: number;
};

/** Values Admin can edit per template. Law and rule names are never code constants. */
export const HANDBOOK_WORDING_KEYS = ["employment_law", "licensing_rule"] as const;
export type HandbookWordingKey = (typeof HANDBOOK_WORDING_KEYS)[number];

/** Province names. EN name, FR name with its French preposition ("au Manitoba"). */
const PROVINCE_WORDS: Record<ProvinceCode, { en: string; frIn: string }> = {
  BC: { en: "British Columbia", frIn: "en Colombie-Britannique" },
  AB: { en: "Alberta", frIn: "en Alberta" },
  SK: { en: "Saskatchewan", frIn: "en Saskatchewan" },
  MB: { en: "Manitoba", frIn: "au Manitoba" },
  ON: { en: "Ontario", frIn: "en Ontario" },
  QC: { en: "Quebec", frIn: "au Québec" },
  NB: { en: "New Brunswick", frIn: "au Nouveau-Brunswick" },
  NS: { en: "Nova Scotia", frIn: "en Nouvelle-Écosse" },
  PE: { en: "Prince Edward Island", frIn: "à l’Île-du-Prince-Édouard" },
  NL: { en: "Newfoundland and Labrador", frIn: "à Terre-Neuve-et-Labrador" },
  YT: { en: "Yukon", frIn: "au Yukon" },
  NT: { en: "Northwest Territories", frIn: "dans les Territoires du Nord-Ouest" },
  NU: { en: "Nunavut", frIn: "au Nunavut" },
};

/**
 * Generic phrase used until Admin enters and confirms the real name.
 * It names the province, never a statute, so it is never a false fact.
 */
export function defaultProvinceWording(
  province: ProvinceCode,
): Record<HandbookWordingKey, HandbookWording> {
  const words = PROVINCE_WORDS[province];
  return {
    employment_law: {
      en: `the employment standards rules in ${words.en}`,
      fr: `les règles sur les normes du travail ${words.frIn}`,
      status: "placeholder",
    },
    licensing_rule: {
      en: `the child care licensing rules in ${words.en}`,
      fr: `les règles de permis des services de garde ${words.frIn}`,
      status: "placeholder",
    },
  };
}

/** French first for Quebec, both for New Brunswick, English first elsewhere. */
export function handbookPrimaryLanguage(province: ProvinceCode): "en" | "fr" | "both" {
  if (province === "QC") return "fr";
  if (province === "NB") return "both";
  return "en";
}

/** The province row if Admin made one, else the national row. */
export function pickHandbookTemplate(
  templates: readonly HandbookTemplate[],
  kind: HandbookTemplate["kind"],
  province: string | null | undefined,
): HandbookTemplate | null {
  const code = normalizeProvince(province);
  const ofKind = templates.filter((row) => row.kind === kind);
  return (
    (code && ofKind.find((row) => normalizeProvince(row.province) === code)) ||
    ofKind.find((row) => row.province === null) ||
    null
  );
}

function usableWording(value: HandbookWording | undefined): value is HandbookWording {
  return Boolean(value && value.en.trim() && value.fr.trim());
}

export type RenderedHandbookTemplate = {
  province: ProvinceCode;
  language: "en" | "fr" | "both";
  sections: HandbookSection[];
  /** Wording keys still showing placeholder text. The owner sees these flagged. */
  placeholders: HandbookWordingKey[];
  /** {{names}} in the text that no value filled. Left as typed so the owner sees them. */
  unresolved: string[];
};

/**
 * Fill a template for one centre. Values come from (in order) the province
 * row, the national row, then the generic phrase. Unknown provinces fall back
 * to Manitoba, the same default as `daycares.province`.
 */
export function renderHandbookTemplate(input: {
  template: HandbookTemplate;
  national?: HandbookTemplate | null;
  province: string | null | undefined;
  centreName: string;
}): RenderedHandbookTemplate {
  const province = normalizeProvince(input.province) ?? "MB";
  const fallback = defaultProvinceWording(province);
  const words = PROVINCE_WORDS[province];
  const placeholders: HandbookWordingKey[] = [];
  const values: Record<string, { en: string; fr: string }> = {
    centre_name: { en: input.centreName.trim(), fr: input.centreName.trim() },
    province_name: { en: words.en, fr: words.frIn },
  };
  for (const key of HANDBOOK_WORDING_KEYS) {
    const own = input.template.wording?.[key];
    const national = input.national?.wording?.[key];
    const chosen = usableWording(own) ? own : usableWording(national) ? national : fallback[key];
    if (chosen.status !== "confirmed") placeholders.push(key);
    values[key] = { en: chosen.en.trim(), fr: chosen.fr.trim() };
  }
  const unresolved = new Set<string>();
  const fill = (text: string, language: HandbookLanguage) =>
    text.replace(/\{\{\s*([a-z_]+)\s*\}\}/g, (match, name: string) => {
      const value = values[name]?.[language];
      if (value) return value;
      unresolved.add(name);
      return match;
    });
  const sections = withHandbookFooter(
    sanitizeHandbookSections(input.template.sections).map((row) => ({
      key: row.key,
      title_en: fill(row.title_en, "en"),
      title_fr: fill(row.title_fr, "fr"),
      body_en: fill(row.body_en, "en"),
      body_fr: fill(row.body_fr, "fr"),
    })),
  );
  return {
    province,
    language: handbookPrimaryLanguage(province),
    sections,
    placeholders,
    unresolved: [...unresolved],
  };
}

/** Every province and territory has generic wording, so no centre is left without a template. */
export const HANDBOOK_PROVINCES: readonly ProvinceCode[] = PROVINCE_CODES;

// ---------------------------------------------------------------------------
// Role gate (HR-01 table). The server calls these in every handbook function.
// ---------------------------------------------------------------------------

export type HandbookActor = {
  /** Profile role, or "guest" with no session. */
  appRole: string | null | undefined;
  /** The user owns this daycare (`provider_daycares`). */
  ownsTarget: boolean;
  /** Active `centre_members` row for this daycare only. Null for another centre or none. */
  membership: MemberAccess | null;
};

export type HandbookDecision =
  | { ok: true }
  | { ok: false; status: 404; error: string }
  | { ok: false; status: 403; error: string };

const NOT_FOUND = { ok: false, status: 404, error: ACCESS_NOT_FOUND } as const;
const FORBIDDEN = { ok: false, status: 403, error: STAFF_AREA_DENIED } as const;

/**
 * Edit, publish, archive and compare. Owner yes. Manager yes by the manager
 * preset (`handbook: "edit"`), unless the owner lowered it with a custom grant.
 * Other members 403. Everyone else 404, Admin too:
 * Admin keeps the master templates and never opens a centre's handbook.
 */
export function decideHandbookEdit(input: HandbookActor & { flagOn: boolean }): HandbookDecision {
  if (!input.flagOn || input.appRole !== "provider") return NOT_FOUND;
  if (input.ownsTarget || input.membership?.role === "owner") return { ok: true };
  if (!input.membership) return NOT_FOUND;
  if (
    input.membership.role === "manager" &&
    allows(grantsForMember(input.membership), "handbook", "edit")
  ) {
    return { ok: true };
  }
  return FORBIDDEN;
}

/**
 * Read the current published version. Any active member of this centre, or
 * its owner. Staff read it on their staff page, not on `desk=employees`.
 */
export function decideHandbookRead(input: HandbookActor & { flagOn: boolean }): HandbookDecision {
  if (!input.flagOn || input.appRole !== "provider") return NOT_FOUND;
  if (input.ownsTarget || input.membership) return { ok: true };
  return NOT_FOUND;
}
