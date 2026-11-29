/**
 * HR-04 staff code of conduct: pure logic only. No server or database imports,
 * so Node tests and the browser can both load this file.
 * FEATURE_CODE_OF_CONDUCT defaults off and also needs FEATURE_STAFF_HANDBOOK.
 * Nothing here sends anything: notices go through an injected notifier whose
 * default is a stub that only records what it was given (HR-02).
 *
 * It reuses the handbook (HR-01) and the read-and-sign flow (HR-03) with
 * `handbooks.kind = 'code_of_conduct'`.
 *
 * No statute or college name is written here. Those come from the
 * Admin-edited `conduct_province_refs` rows, which all start as placeholders.
 * A name is shown only when its row is `confirmed`.
 *
 * Cycle length, reminder timings and the scope of the sign screen are configurable.
 */

import { ACCESS_NOT_FOUND } from "./access-control.ts";
import { normalizeProvince, PROVINCE_CODES, type ProvinceCode } from "./curriculum/pack.ts";
import {
  decideHandbookAckAccess,
  DEFAULT_HANDBOOK_ACK_ACCESS,
  DEFAULT_HANDBOOK_REMINDERS,
  sanitizeReminderConfig,
  staffHandbookStatus,
  type HandbookAckAccessConfig,
  type HandbookAcknowledgement,
  type HandbookReminderConfig,
  type PublishedHandbookVersion,
} from "./staff-handbook-ack.ts";
import { STAFF_AREA_DENIED } from "./staff-permissions.ts";
import {
  HANDBOOK_RETENTION_YEARS,
  HANDBOOK_STAFF_HREF,
  decideHandbookEdit,
  decideHandbookRead,
  handbookRetentionUntil,
  pickHandbookTemplate,
  renderHandbookTemplate,
  type HandbookActor,
  type HandbookDecision,
  type HandbookLanguage,
  type HandbookSection,
  type HandbookTemplate,
  type WordingStatus,
} from "./staff-handbook.ts";

export const CODE_OF_CONDUCT_FLAG = "FEATURE_CODE_OF_CONDUCT";
export const CODE_OF_CONDUCT_KIND = "code_of_conduct" as const;
export const CONDUCT_SIGN_HREF = HANDBOOK_STAFF_HREF;

/** Retain archived versions and their signature records under the handbook policy. */
export const conductRetentionUntil = handbookRetentionUntil;

// ---------------------------------------------------------------------------
// Config (Kyle's open decisions). Defaults are offers from the spec, not rules.
// ---------------------------------------------------------------------------

export type ConductBlockScope = "desk_landing" | "all_provider_routes";
export type ConductTemplateAuthor = "admin_master" | "owner_only";

export type CodeOfConductConfig = {
  /** Months between signatures. 1–36. */
  cycleMonths: number;
  /** Days before the anniversary that the new due item appears. 0–90. */
  createDaysBefore: number;
  /** HR-03 reminder timings (in-app rows only). */
  reminders: HandbookReminderConfig;
  /** Minimum retention for archived versions and signatures. */
  retentionYears: typeof HANDBOOK_RETENTION_YEARS;
  /** A manager may edit only with the `handbook` edit grant, and only if this is on. */
  managerCanEdit: boolean;
  /** Who may see the team list and others' records (HR-03 config). */
  ackAccess: HandbookAckAccessConfig;
  /** Where staff read and sign it. The sign screen block sends people here. */
  signPath: typeof CONDUCT_SIGN_HREF;
  /** Paths the block never covers: sign out, help, language switch. */
  exemptPathPrefixes: string[];
  blockScope: ConductBlockScope;
  /** Admin master text offered to owners, or owners start from blank. */
  templateAuthor: ConductTemplateAuthor;
};

export const CONDUCT_CYCLE_MIN = 1;
export const CONDUCT_CYCLE_MAX = 36;

export const DEFAULT_CODE_OF_CONDUCT_CONFIG: CodeOfConductConfig = {
  cycleMonths: 12,
  createDaysBefore: 0,
  reminders: DEFAULT_HANDBOOK_REMINDERS,
  retentionYears: HANDBOOK_RETENTION_YEARS,
  managerCanEdit: true,
  ackAccess: DEFAULT_HANDBOOK_ACK_ACCESS,
  signPath: CONDUCT_SIGN_HREF,
  exemptPathPrefixes: ["/sign-out", "/logout", "/help", "/language", "/fr/help"],
  blockScope: "desk_landing",
  templateAuthor: "admin_master",
};

function intIn(value: unknown, min: number, max: number): number | null {
  const n = typeof value === "string" && value.trim() ? Number(value) : value;
  return Number.isInteger(n) && (n as number) >= min && (n as number) <= max ? (n as number) : null;
}

export function sanitizeCycleMonths(value: unknown): number {
  return (
    intIn(value, CONDUCT_CYCLE_MIN, CONDUCT_CYCLE_MAX) ?? DEFAULT_CODE_OF_CONDUCT_CONFIG.cycleMonths
  );
}

/** Fill gaps with defaults and drop bad values. */
export function sanitizeConductConfig(raw: unknown): CodeOfConductConfig {
  const d = DEFAULT_CODE_OF_CONDUCT_CONFIG;
  const s = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const exempt = Array.isArray(s.exemptPathPrefixes)
    ? s.exemptPathPrefixes.filter((p): p is string => typeof p === "string" && p.startsWith("/"))
    : d.exemptPathPrefixes;
  return {
    cycleMonths: sanitizeCycleMonths(s.cycleMonths),
    createDaysBefore: intIn(s.createDaysBefore, 0, 90) ?? d.createDaysBefore,
    reminders: s.reminders === undefined ? d.reminders : sanitizeReminderConfig(s.reminders),
    retentionYears: d.retentionYears,
    managerCanEdit: typeof s.managerCanEdit === "boolean" ? s.managerCanEdit : d.managerCanEdit,
    ackAccess:
      s.ackAccess && typeof s.ackAccess === "object"
        ? (s.ackAccess as HandbookAckAccessConfig)
        : d.ackAccess,
    signPath: d.signPath,
    exemptPathPrefixes: exempt,
    blockScope: s.blockScope === "all_provider_routes" ? "all_provider_routes" : d.blockScope,
    templateAuthor: s.templateAuthor === "owner_only" ? "owner_only" : d.templateAuthor,
  };
}

// ---------------------------------------------------------------------------
// Province references (Admin-edited `conduct_province_refs`)
// ---------------------------------------------------------------------------

export type ConductProvinceRef = {
  province: ProvinceCode;
  childProtectionStatuteEn: string;
  childProtectionStatuteFr: string;
  statuteUrl: string | null;
  eceCollegeCodeEn: string;
  eceCollegeCodeFr: string;
  eceCollegeUrl: string | null;
  status: WordingStatus;
  checkedOn: string | null;
};

/** Every province and territory starts blank and `placeholder`. Admin fills and confirms them. */
export function defaultConductProvinceRefs(): ConductProvinceRef[] {
  return PROVINCE_CODES.map((province) => ({
    province,
    childProtectionStatuteEn: "",
    childProtectionStatuteFr: "",
    statuteUrl: null,
    eceCollegeCodeEn: "",
    eceCollegeCodeFr: "",
    eceCollegeUrl: null,
    status: "placeholder",
    checkedOn: null,
  }));
}

const text = (value: unknown, max = 300) =>
  typeof value === "string" ? value.trim().slice(0, max) : "";
const httpsUrl = (value: unknown) =>
  typeof value === "string" && /^https:\/\/[^\s]+$/.test(value.trim())
    ? value.trim().slice(0, 500)
    : null;

/** Clean an Admin edit. Unknown province: null. Anything but `confirmed` is a placeholder. */
export function sanitizeConductProvinceRef(raw: unknown): ConductProvinceRef | null {
  const s = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const province = normalizeProvince(typeof s.province === "string" ? s.province : null);
  if (!province) return null;
  const checked =
    typeof s.checkedOn === "string" && /^\d{4}-\d{2}-\d{2}$/.test(s.checkedOn) ? s.checkedOn : null;
  return {
    province,
    childProtectionStatuteEn: text(s.childProtectionStatuteEn),
    childProtectionStatuteFr: text(s.childProtectionStatuteFr),
    statuteUrl: httpsUrl(s.statuteUrl),
    eceCollegeCodeEn: text(s.eceCollegeCodeEn),
    eceCollegeCodeFr: text(s.eceCollegeCodeFr),
    eceCollegeUrl: httpsUrl(s.eceCollegeUrl),
    status: s.status === "confirmed" ? "confirmed" : "placeholder",
    checkedOn: checked,
  };
}

export const CONDUCT_TOKENS = ["child_protection_statute", "ece_college_code"] as const;
export type ConductToken = (typeof CONDUCT_TOKENS)[number];

export const CONDUCT_CHECK_LAW: Record<HandbookLanguage, string> = {
  en: "Verify for your province",
  fr: "À vérifier pour votre province",
};

export type ConductTokenValue = {
  text: string;
  url: string | null;
  status: WordingStatus;
};

/**
 * The text for one token in one language. A name is used only when the row is
 * `confirmed` and has a name in that language. Otherwise show the verification label.
 */
export function conductTokenValue(
  ref: ConductProvinceRef | null | undefined,
  token: ConductToken,
  language: HandbookLanguage,
): ConductTokenValue {
  const fallback = { text: CONDUCT_CHECK_LAW[language], url: null, status: "placeholder" as const };
  if (!ref || ref.status !== "confirmed") return fallback;
  if (token === "child_protection_statute") {
    const name = language === "fr" ? ref.childProtectionStatuteFr : ref.childProtectionStatuteEn;
    if (!name) return fallback;
    return {
      text: `${CONDUCT_CHECK_LAW[language]} — ${name}.`,
      url: ref.statuteUrl,
      status: "confirmed",
    };
  }
  const code = language === "fr" ? ref.eceCollegeCodeFr : ref.eceCollegeCodeEn;
  if (!code) return fallback;
  return {
    text:
      language === "fr"
        ? `${CONDUCT_CHECK_LAW.fr}. Si vous êtes membre de l’ordre des éducatrices et éducateurs de la petite enfance, suivez aussi : ${code}.`
        : `${CONDUCT_CHECK_LAW.en}. If you are a member of the early childhood educators’ college, also follow: ${code}.`,
    url: ref.eceCollegeUrl,
    status: "confirmed",
  };
}

// ---------------------------------------------------------------------------
// Starter template for the owner or manager to edit before publishing.
// ---------------------------------------------------------------------------

const S = (
  key: string,
  title_en: string,
  title_fr: string,
  body_en: string,
  body_fr: string,
): HandbookSection => ({
  key,
  title_en,
  title_fr,
  body_en,
  body_fr,
});

/** Centre policy examples. See docs/hr04-starter-sources.md for sources. */
export const CONDUCT_STARTER_SECTIONS: readonly HandbookSection[] = [
  S(
    "guidance",
    "Respectful guidance",
    "Accompagnement respectueux",
    CONDUCT_CHECK_LAW.en + "\nGuide children with patience and respect. Never hit, shake, threaten, shame or yell at a child. Never take away food, rest or toilet use as a punishment.",
    CONDUCT_CHECK_LAW.fr + "\nGuidez les enfants avec patience et respect. Ne frappez, ne secouez, ne menacez, n’humiliez et ne criez jamais après un enfant. Ne privez jamais un enfant de nourriture, de repos ou de toilettes pour le punir.",
  ),
  S(
    "duty-to-report",
    "Report suspected abuse",
    "Signaler un mauvais traitement soupçonné",
    "If you think a child is being harmed or neglected, report it right away to child protection. Tell {{centre_name}} too, unless that person is involved.\n{{child_protection_statute}}",
    "Si vous croyez qu’un enfant est maltraité ou négligé, signalez-le tout de suite à la protection de l’enfance. Avisez aussi {{centre_name}}, sauf si la personne en cause en fait partie.\n{{child_protection_statute}}",
  ),
  S(
    "confidentiality",
    "Keep family information private",
    "Garder les renseignements des familles confidentiels",
    CONDUCT_CHECK_LAW.en + "\nKeep family information private. Share it only with people who need it for their work or when disclosure is required.",
    CONDUCT_CHECK_LAW.fr + "\nProtégez les renseignements des familles. Communiquez-les seulement aux personnes qui en ont besoin pour leur travail ou lorsque leur divulgation est obligatoire.",
  ),
  S(
    "phones-photos",
    "Phones and photos",
    "Téléphones et photos",
    "Never take photos or videos of children on your own phone. Use the centre’s approved photo process and check the family’s consent.",
    "Ne prenez jamais de photos ni de vidéos d’enfants avec votre propre téléphone. Suivez la procédure du service de garde et vérifiez le consentement de la famille.",
  ),
  S(
    "social-gifts-babysitting",
    "Social media, gifts and babysitting",
    "Réseaux sociaux, cadeaux et gardiennage",
    "Do not post about children or families. Do not accept large gifts. Ask {{centre_name}} before you babysit for a family from the centre.",
    "Ne publiez rien sur les enfants ou les familles. N’acceptez pas de cadeaux de valeur. Demandez à {{centre_name}} avant de garder les enfants d’une famille du centre.",
  ),
  S(
    "drugs-alcohol",
    "Drugs and alcohol",
    "Drogues et alcool",
    "Never work under the influence of alcohol, cannabis or drugs that affect your judgment.",
    "Ne travaillez jamais sous l’effet de l’alcool, du cannabis ou de drogues qui nuisent à votre jugement.",
  ),
  S(
    "anti-harassment",
    "No harassment",
    "Aucun harcèlement",
    "Treat co-workers and families with respect. Harassment and bullying are not allowed. Tell {{centre_name}} if it happens to you or someone else.",
    "Traitez vos collègues et les familles avec respect. Le harcèlement et l’intimidation sont interdits. Avisez {{centre_name}} si cela vous arrive ou arrive à quelqu’un d’autre.",
  ),
  S(
    "ece-college",
    "Professional code",
    "Code professionnel",
    "{{ece_college_code}}",
    "{{ece_college_code}}",
  ),
];

type EditableConductStarter = HandbookTemplate & {
  status: WordingStatus;
  editorNote: Record<HandbookLanguage, string>;
};

export function conductStarterTemplate(): EditableConductStarter {
  return {
    kind: CODE_OF_CONDUCT_KIND,
    province: null,
    sections: CONDUCT_STARTER_SECTIONS.map((row) => ({ ...row })),
    version: 1,
    status: "placeholder",
    editorNote: {
      en: "Editable starter from KidEase. Adapt it to your centre before publishing.",
      fr: "Modèle modifiable de KidEase. Adaptez-le à votre service de garde avant de le publier.",
    },
  };
}

/** The template an owner starts from. Owner-only mode: null (blank start). */
export function conductTemplateForCentre(input: {
  templates: readonly HandbookTemplate[];
  province: string | null | undefined;
  config: CodeOfConductConfig;
}): (HandbookTemplate & Partial<Pick<EditableConductStarter, "editorNote">>) | null {
  if (input.config.templateAuthor === "owner_only") return null;
  return (
    pickHandbookTemplate(input.templates, CODE_OF_CONDUCT_KIND, input.province) ??
    conductStarterTemplate()
  );
}

export type RenderedConductTemplate = ReturnType<typeof renderHandbookTemplate> & {
  conductPlaceholders: ConductToken[];
  links: { token: ConductToken; language: HandbookLanguage; url: string }[];
};

/**
 * Fill the code for one centre. Conduct tokens come from the province row
 * (confirmed only); centre and province names use the HR-01 renderer, which
 * also adds the fixed "Review with your own advisor." footer.
 */
export function renderConductTemplate(input: {
  template: HandbookTemplate;
  national?: HandbookTemplate | null;
  provinceRef: ConductProvinceRef | null | undefined;
  province: string | null | undefined;
  centreName: string;
}): RenderedConductTemplate {
  const used = new Set<ConductToken>();
  const links: RenderedConductTemplate["links"] = [];
  const seenLinks = new Set<string>();
  const fill = (value: string, language: HandbookLanguage) =>
    value.replace(
      /\{\{\s*(child_protection_statute|ece_college_code)\s*\}\}/g,
      (_m, name: ConductToken) => {
        const v = conductTokenValue(input.provinceRef, name, language);
        if (v.status !== "confirmed") used.add(name);
        if (v.url && !seenLinks.has(`${name}:${language}`)) {
          seenLinks.add(`${name}:${language}`);
          links.push({ token: name, language, url: v.url });
        }
        return v.text;
      },
    );
  const template: HandbookTemplate = {
    ...input.template,
    sections: input.template.sections.map((row) => ({
      ...row,
      body_en: fill(row.body_en, "en"),
      body_fr: fill(row.body_fr, "fr"),
    })),
  };
  const rendered = renderHandbookTemplate({
    template,
    national: input.national,
    province: input.province,
    centreName: input.centreName,
  });
  return { ...rendered, conductPlaceholders: CONDUCT_TOKENS.filter((t) => used.has(t)), links };
}

// ---------------------------------------------------------------------------
// Cycle dates and the due-item job
// ---------------------------------------------------------------------------

const DATE = /^(\d{4})-(\d{2})-(\d{2})$/;
const DAY_MS = 86_400_000;
const pad = (n: number) => String(n).padStart(2, "0");

/** Add months to YYYY-MM-DD; a day past the month's end becomes the last day (Feb 29 → Feb 28). */
export function addMonthsClamped(date: string, months: number): string | null {
  const m = DATE.exec(date);
  if (!m || !Number.isInteger(months)) return null;
  const total = Number(m[1]) * 12 + (Number(m[2]) - 1) + months;
  const year = Math.floor(total / 12);
  const month = (total % 12) + 1;
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate();
  return `${year}-${pad(month)}-${pad(Math.min(Number(m[3]), last))}`;
}

function shiftDays(date: string, days: number): string {
  return new Date(Date.parse(`${date}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** The calendar date of an instant in the centre's time zone, as YYYY-MM-DD. */
export function localDateOf(iso: string, timeZone: string): string | null {
  const ms = Date.parse(iso);
  if (!Number.isFinite(ms)) return null;
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(ms);
}

/** Next due date: the anniversary of the last signature, `cycleMonths` later. */
export function nextConductDueOn(
  lastSignedOn: string | null | undefined,
  cycleMonths: unknown,
): string | null {
  return lastSignedOn ? addMonthsClamped(lastSignedOn, sanitizeCycleMonths(cycleMonths)) : null;
}

export type ConductCycleMember = {
  memberId: string;
  /** Owners are never put on the cycle by this job. */
  role: string;
  active: boolean;
  /** Local date of the last signed (not rejected) record, or null. */
  lastSignedOn: string | null;
};

export type ConductDueItem = {
  versionId: string;
  memberId: string;
  dueOn: string;
  reason: "onboarding" | "cycle";
};

/**
 * Daily job (or lazy check on desk load). For each active non-owner member:
 * never signed → an onboarding item due today; signed → an item on the
 * anniversary once it is within `createDaysBefore`. A member who already has
 * an open item, or an item for that same date, is skipped, so running it
 * twice the same day adds nothing.
 */
export function planConductCycleDueItems(input: {
  versionId: string;
  today: string;
  members: readonly ConductCycleMember[];
  existing: readonly { memberId: string; dueOn: string; closed: boolean }[];
  config: Pick<CodeOfConductConfig, "cycleMonths" | "createDaysBefore">;
}): ConductDueItem[] {
  if (!DATE.test(input.today)) return [];
  const open = new Set(input.existing.filter((row) => !row.closed).map((row) => row.memberId));
  const taken = new Set(input.existing.map((row) => `${row.memberId}:${row.dueOn}`));
  const horizon = shiftDays(input.today, Math.max(0, input.config.createDaysBefore));
  const out: ConductDueItem[] = [];
  for (const member of input.members) {
    if (!member.active || member.role === "owner" || open.has(member.memberId)) continue;
    const dueOn = member.lastSignedOn
      ? nextConductDueOn(member.lastSignedOn, input.config.cycleMonths)
      : input.today;
    if (!dueOn || dueOn > horizon || taken.has(`${member.memberId}:${dueOn}`)) continue;
    open.add(member.memberId);
    taken.add(`${member.memberId}:${dueOn}`);
    out.push({
      versionId: input.versionId,
      memberId: member.memberId,
      dueOn,
      reason: member.lastSignedOn ? "cycle" : "onboarding",
    });
  }
  return out;
}

// ---------------------------------------------------------------------------
// Status per member and the Employees desk chip (owner view only)
// ---------------------------------------------------------------------------

export type ConductChipState = "signed" | "due" | "overdue" | "not_signed";
export type ConductChip = {
  state: ConductChipState;
  label: string;
  dueOn: string | null;
  signedOn: string | null;
};

const fmt = (date: string, language: HandbookLanguage, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat(language === "fr" ? "fr-CA" : "en-CA", {
    ...options,
    timeZone: "UTC",
  }).format(Date.parse(`${date}T00:00:00Z`));

/**
 * One member's state: signed this cycle on the current baseline version, or
 * due / overdue / not signed. Uses the HR-03 status, then the cycle date.
 */
export function conductMemberChip(input: {
  memberId: string;
  versions: readonly PublishedHandbookVersion[];
  acknowledgements: readonly HandbookAcknowledgement[];
  /** Open due item date, if any. */
  dueOn?: string | null;
  today: string;
  timeZone: string;
  cycleMonths: unknown;
  language: HandbookLanguage;
}): ConductChip {
  const status = staffHandbookStatus({
    memberId: input.memberId,
    name: "",
    versions: input.versions,
    acknowledgements: input.acknowledgements,
    dueOn: input.dueOn,
    today: input.today,
  });
  const signedOn = status.signedAt ? localDateOf(status.signedAt, input.timeZone) : null;
  const anniversary = nextConductDueOn(signedOn, input.cycleMonths);
  const fr = input.language === "fr";
  if (status.state === "signed_current" && anniversary && input.today < anniversary) {
    const when = fmt(signedOn!, input.language, { month: "short", year: "numeric" });
    return {
      state: "signed",
      label: fr ? `Signé en ${when}` : `Signed ${when}`,
      dueOn: null,
      signedOn,
    };
  }
  const dueOn = input.dueOn ?? (status.state === "signed_current" ? anniversary : null);
  if (!dueOn) {
    return {
      state: "not_signed",
      label: fr ? "Pas encore signé" : "Not signed yet",
      dueOn: null,
      signedOn,
    };
  }
  if (dueOn < input.today)
    return { state: "overdue", label: fr ? "En retard" : "Overdue", dueOn, signedOn };
  const day = fmt(dueOn, input.language, { month: "short", day: "numeric" });
  return { state: "due", label: fr ? `À signer d’ici le ${day}` : `Due ${day}`, dueOn, signedOn };
}

/** Whether a member has signed for the current cycle (used by the onboarding block). */
export function conductSignedThisCycle(chip: ConductChip): boolean {
  return chip.state === "signed";
}

// ---------------------------------------------------------------------------
// Onboarding block (the sign screen first). Never traps anyone.
// ---------------------------------------------------------------------------

export type ConductBlockDecision = { blocked: false } | { blocked: true; redirectTo: string };

/**
 * Staff without a signature for the current code see the sign screen first.
 * Never blocked: flags off, no published code, the owner, non-provider roles,
 * the sign screen itself, sign out, help and the language switch.
 */
export function decideConductOnboardingBlock(input: {
  flagOn: boolean;
  handbookFlagOn: boolean;
  appRole: string | null | undefined;
  ownsTarget: boolean;
  membershipRole: string | null | undefined;
  hasPublishedCode: boolean;
  signedThisCycle: boolean;
  path: string;
  isDeskLanding: boolean;
  /** The request is for the sign screen itself (`config.signPath`). */
  isSignScreen: boolean;
  config: Pick<CodeOfConductConfig, "exemptPathPrefixes" | "blockScope" | "signPath">;
}): ConductBlockDecision {
  if (!input.flagOn || !input.handbookFlagOn || input.appRole !== "provider")
    return { blocked: false };
  if (input.ownsTarget || input.membershipRole === "owner" || !input.membershipRole)
    return { blocked: false };
  if (!input.hasPublishedCode || input.signedThisCycle || input.isSignScreen)
    return { blocked: false };
  const path = input.path.split(/[?#]/)[0] || "/";
  if (
    input.config.exemptPathPrefixes.some(
      (prefix) => path === prefix || path.startsWith(`${prefix}/`),
    )
  ) {
    return { blocked: false };
  }
  if (input.config.blockScope === "desk_landing" && !input.isDeskLanding) return { blocked: false };
  return { blocked: true, redirectTo: input.config.signPath };
}

// ---------------------------------------------------------------------------
// Role gate. Both flags must be on. Actor fields are relative to the centre.
// ---------------------------------------------------------------------------

export type ConductAction =
  | { kind: "edit" }
  | { kind: "distribute" }
  | { kind: "read" }
  | { kind: "sign" }
  | { kind: "team_status" }
  | { kind: "record"; recordMemberId: string; actorMemberId: string | null };

const NOT_FOUND = { ok: false, status: 404, error: ACCESS_NOT_FOUND } as const;

/**
 * HR-04 role table. Guests, parents, Government, Admin and support: 404 on
 * every centre action. Staff read and sign their own. Owners and managers
 * can edit, distribute and see team status by default. Custom grants can
 * restrict a manager, and `managerCanEdit` controls edits and distribution.
 */
export function decideConductAccess(
  input: HandbookActor & {
    flagOn: boolean;
    handbookFlagOn: boolean;
    action: ConductAction;
    config: Pick<CodeOfConductConfig, "managerCanEdit" | "ackAccess">;
  },
): HandbookDecision {
  const flagOn = input.flagOn && input.handbookFlagOn;
  const actor = {
    appRole: input.appRole,
    ownsTarget: input.ownsTarget,
    membership: input.membership,
    flagOn,
  };
  const { action } = input;
  if (action.kind === "edit" || action.kind === "distribute") {
    const isOwner = input.ownsTarget || input.membership?.role === "owner";
    if (
      flagOn &&
      !isOwner &&
      input.membership?.role === "manager" &&
      !input.config.managerCanEdit
    ) {
      return input.appRole === "provider"
        ? { ok: false, status: 403, error: STAFF_AREA_DENIED }
        : NOT_FOUND;
    }
    return decideHandbookEdit(actor);
  }
  if (action.kind === "read") return decideHandbookRead(actor);
  return decideHandbookAckAccess({ ...actor, action, config: input.config.ackAccess });
}

/** Admin keeps the national and province master templates and the province rows. No centre rows. */
export function decideConductAdmin(input: {
  flagOn: boolean;
  appRole: string | null | undefined;
}): HandbookDecision {
  return input.flagOn && input.appRole === "admin" ? { ok: true } : NOT_FOUND;
}

// ---------------------------------------------------------------------------
// Parent payload guard. Code of conduct data never reaches parents.
// ---------------------------------------------------------------------------

const CONDUCT_FIELD =
  /code_?of_?conduct|conduct(Chip|Status|Due|Signed|Placeholders)|conduct_(chip|status|due|signed)/i;

/** Paths of keys (or string values) in a payload that look like code of conduct data. */
export function findConductFields(payload: unknown, path = "$", out: string[] = []): string[] {
  if (typeof payload === "string") {
    if (CONDUCT_FIELD.test(payload)) out.push(path);
    return out;
  }
  if (!payload || typeof payload !== "object") return out;
  for (const [key, value] of Object.entries(payload as Record<string, unknown>)) {
    const next = Array.isArray(payload) ? `${path}[${key}]` : `${path}.${key}`;
    if (!Array.isArray(payload) && CONDUCT_FIELD.test(key)) out.push(next);
    findConductFields(value, next, out);
  }
  return out;
}

// ---------------------------------------------------------------------------
// Notices (HR-02 rule): stub only. One delivery record per selected recipient.
// ---------------------------------------------------------------------------

export type ConductNoticeKind = "new_version" | "cycle_due" | "reminder";
export type ConductDelivery = {
  memberId: string;
  kind: ConductNoticeKind;
  channel: "in_app";
  status: "stub";
};

export type ConductNotifier = { deliver: (delivery: ConductDelivery) => void | Promise<void> };

/** Default notifier: records the call and sends nothing. No mailer, no SMS, no network. */
export function createStubConductNotifier(): ConductNotifier & { delivered: ConductDelivery[] } {
  const delivered: ConductDelivery[] = [];
  return { delivered, deliver: (delivery) => void delivered.push({ ...delivery }) };
}

/** One record per selected, active member. Unselected or inactive members get nothing. */
export function planConductDeliveries(input: {
  kind: ConductNoticeKind;
  selectedMemberIds: readonly string[];
  activeMemberIds: readonly string[];
}): ConductDelivery[] {
  const active = new Set(input.activeMemberIds);
  const seen = new Set<string>();
  const out: ConductDelivery[] = [];
  for (const memberId of input.selectedMemberIds) {
    if (!active.has(memberId) || seen.has(memberId)) continue;
    seen.add(memberId);
    out.push({ memberId, kind: input.kind, channel: "in_app", status: "stub" });
  }
  return out;
}

export async function dispatchConductDeliveries(
  deliveries: readonly ConductDelivery[],
  notifier: ConductNotifier = createStubConductNotifier(),
): Promise<number> {
  for (const delivery of deliveries) await notifier.deliver(delivery);
  return deliveries.length;
}
