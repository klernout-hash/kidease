/**
 * Parent categories from docs/data/category-taxonomy (coverage study, 2026-11-30).
 *
 * Three tiers, and only the first two can be public on their own:
 *   registry      Licence type, ages and program flags from an official licence file
 *                 (the facility-type column, registry age capacity, registry flags by id).
 *   owner         Declared by the centre. Public only once the claim is verified.
 *   unconfirmed   Name keywords (Montessori, Waldorf, Reggio, summer program). Internal
 *                 only: used to prompt the owner at claim. Never shown to parents until
 *                 a verified owner declares the same tag.
 * A name, a city or a province default never makes a public category.
 */

import registryFlags from "./data/subsidy-yes.json" with { type: "json" };
import { classifyFacilityType } from "./facility-type.ts";
import { listingSubsidy } from "./fee-program.ts";
import { standardGroupsForRange } from "./standard-age-groups.ts";
import { listingStatusFromClaim } from "./listing-status.ts";

export const PARENT_CATEGORY_KEYS = [
  "licence_child_care_centre",
  "licence_cpe",
  "licence_garderie_subventionnee",
  "licence_garderie_non_subventionnee",
  "licence_family_home",
  "licence_home_agency",
  "licence_group_family",
  "licence_preschool",
  "licence_school_age",
  "licence_drop_in",
  "age_infant",
  "age_toddler",
  "age_preschool",
  "age_school_age",
  "tag_montessori",
  "tag_reggio",
  "tag_waldorf",
  "tag_nature_forest",
  "tag_french",
  "tag_bilingual",
  "tag_indigenous_led",
  "tag_faith_based",
  "tag_inclusive",
  "tag_extended_hours",
  "tag_overnight",
  "tag_part_time",
  "tag_reduced_fee",
  "tag_non_profit",
  "tag_seasonal_camp",
] as const;

export type ParentCategoryKey = (typeof PARENT_CATEGORY_KEYS)[number];
export type ParentCategoryGroup = "licence_type" | "ages" | "program";

export const PARENT_CATEGORY_GROUP: Record<ParentCategoryKey, ParentCategoryGroup> = Object.fromEntries(
  PARENT_CATEGORY_KEYS.map((key) => [key, key.startsWith("licence_") ? "licence_type" : key.startsWith("age_") ? "ages" : "program"]),
) as Record<ParentCategoryKey, ParentCategoryGroup>;

/** Copy keys in copy-en.ts / copy-fr.ts and the eight language packs. */
export const PARENT_CATEGORY_COPY = {
  licence_child_care_centre: "catLicenceCentre",
  licence_cpe: "catLicenceCpe",
  licence_garderie_subventionnee: "catLicenceGs",
  licence_garderie_non_subventionnee: "catLicenceGns",
  licence_family_home: "catLicenceFamilyHome",
  licence_home_agency: "catLicenceHomeAgency",
  licence_group_family: "catLicenceGroupFamily",
  licence_preschool: "catLicencePreschool",
  licence_school_age: "catLicenceSchoolAge",
  licence_drop_in: "catLicenceDropIn",
  age_infant: "catAgeInfant",
  age_toddler: "catAgeToddler",
  age_preschool: "catAgePreschool",
  age_school_age: "catAgeSchoolAge",
  tag_montessori: "catTagMontessori",
  tag_reggio: "catTagReggio",
  tag_waldorf: "catTagWaldorf",
  tag_nature_forest: "catTagNature",
  tag_french: "catTagFrench",
  tag_bilingual: "catTagBilingual",
  tag_indigenous_led: "catTagIndigenous",
  tag_faith_based: "catTagFaith",
  tag_inclusive: "catTagInclusive",
  tag_extended_hours: "catTagExtended",
  tag_overnight: "catTagOvernight",
  tag_part_time: "catTagPartTime",
  tag_reduced_fee: "catTagReducedFee",
  tag_non_profit: "catTagNonProfit",
  tag_seasonal_camp: "catTagSeasonal",
} as const satisfies Record<ParentCategoryKey, string>;

export type ParentCategoryCopyKey = (typeof PARENT_CATEGORY_COPY)[ParentCategoryKey];

/** Filter chips in the search panel. Ages and the plain licence classes already have their own controls. */
export const PARENT_CATEGORY_FILTERS: readonly ParentCategoryKey[] = [
  "licence_cpe",
  "licence_garderie_subventionnee",
  "licence_garderie_non_subventionnee",
  "licence_home_agency",
  "tag_reduced_fee",
  "tag_non_profit",
  "tag_part_time",
  "tag_montessori",
  "tag_nature_forest",
  "tag_bilingual",
  "tag_inclusive",
  "tag_extended_hours",
];

const QC_CPE: ReadonlySet<string> = new Set(registryFlags.qcCpe as string[]);
const QC_GS: ReadonlySet<string> = new Set(registryFlags.qcSubsidizedGarderie as string[]);
const QC_GNS: ReadonlySet<string> = new Set(registryFlags.qcNonSubsidizedGarderie as string[]);
const HOME_AGENCY: ReadonlySet<string> = new Set(registryFlags.homeAgency as string[]);

/** Owner-declared amenity keys that map to a parent tag once the claim is verified. */
const OWNER_TAGS: Record<string, ParentCategoryKey> = {
  montessori: "tag_montessori",
  reggio: "tag_reggio",
  waldorf: "tag_waldorf",
  nature: "tag_nature_forest",
  woodland: "tag_nature_forest",
  french: "tag_french",
  bilingual: "tag_bilingual",
  "indigenous-led": "tag_indigenous_led",
  "faith-based": "tag_faith_based",
  inclusive: "tag_inclusive",
  extended: "tag_extended_hours",
  evenings: "tag_extended_hours",
  weekends: "tag_extended_hours",
  overnight: "tag_overnight",
};

/** Medium-confidence name keywords. Internal only until a verified owner declares the tag. */
const NAME_KEYWORDS: Array<[RegExp, ParentCategoryKey]> = [
  [/\bmontessori\b/i, "tag_montessori"],
  [/\b(waldorf|steiner)\b/i, "tag_waldorf"],
  [/\breggio\b/i, "tag_reggio"],
  [/\bsummer camp\b/i, "tag_seasonal_camp"],
];

/** Age capacity that came from a licence file or regulation, not from the owner or a guess. */
const REGISTRY_AGE_SOURCE = /registry|licens|open data|regulat|open\.alberta|gov\.bc|donneesquebec|gnb|novascotia|ontario\.ca/i;

export type ParentCategoryInput = {
  id?: string | null;
  name?: string | null;
  province?: string | null;
  facilityType?: string | null;
  amenities?: string | null;
  feeProgram?: string | null;
  agesKnown?: boolean | null;
  ageMinMonths?: number | null;
  ageMaxMonths?: number | null;
  agesSource?: string | null;
  claimStatus?: string | null;
  claimed?: boolean | null;
  claimedAt?: string | null;
  live?: boolean | null;
};

export type ParentCategories = {
  /** Safe to show parents and to filter on. */
  public: ParentCategoryKey[];
  /** Name-keyword guesses. Never rendered publicly; used for claim prompts. */
  unconfirmed: ParentCategoryKey[];
};

function amenityKeys(raw: string | null | undefined): string[] {
  return String(raw ?? "")
    .split(",")
    .map((part) => part.trim().toLowerCase())
    .filter(Boolean);
}

function ownerVerified(d: ParentCategoryInput): boolean {
  // Same rule as trust.ts isClaimVerified: the claim reached Live.
  const raw = String(d.claimStatus ?? "").trim().toLowerCase();
  if (raw === "unclaimed" || (!raw && !d.claimed && !d.claimedAt)) return false;
  return (
    listingStatusFromClaim(d.claimStatus, {
      live: Boolean(d.live),
      claimedAt: d.claimedAt ?? (d.claimed ? "1" : null),
    }) === "live"
  );
}

function registryAges(d: ParentCategoryInput): ParentCategoryKey[] {
  if (d.agesKnown === false) return [];
  if (!REGISTRY_AGE_SOURCE.test(String(d.agesSource ?? ""))) return [];
  return standardGroupsForRange(d.ageMinMonths, d.ageMaxMonths).map(
    (group) => (group === "school-age" ? "age_school_age" : `age_${group}`) as ParentCategoryKey,
  );
}

export function listingParentCategories(d: ParentCategoryInput): ParentCategories {
  const out = new Set<ParentCategoryKey>();
  const id = String(d.id ?? "").trim();
  const province = String(d.province ?? "").trim().toUpperCase();

  // Licence type: registry only.
  if (province === "QC" && id && QC_CPE.has(id)) {
    out.add("licence_cpe");
    out.add("tag_non_profit"); // A CPE is a non-profit by law (registry type).
  } else if (province === "QC" && id && QC_GS.has(id)) {
    out.add("licence_garderie_subventionnee");
  } else if (province === "QC" && id && QC_GNS.has(id)) {
    out.add("licence_garderie_non_subventionnee");
  }
  if (id && HOME_AGENCY.has(id)) out.add("licence_home_agency");
  const facility = classifyFacilityType(d);
  if (facility.source === "column") {
    if (facility.type === "child_care_centre" && !out.has("licence_cpe") && !out.has("licence_home_agency")) {
      out.add("licence_child_care_centre");
    }
    if (facility.type === "family_home") out.add("licence_family_home");
    if (facility.type === "group_home") out.add("licence_group_family");
    if (facility.type === "nursery_preschool") {
      out.add("licence_preschool");
      out.add("tag_part_time");
    }
    if (facility.type === "school_age") out.add("licence_school_age");
  }

  for (const age of registryAges(d)) out.add(age);
  if (listingSubsidy(d)) out.add("tag_reduced_fee");

  // Owner-declared tags: only from a verified claimed centre.
  const verified = ownerVerified(d);
  if (verified) {
    for (const key of amenityKeys(d.amenities)) {
      const tag = OWNER_TAGS[key];
      if (tag) out.add(tag);
    }
  }

  const unconfirmed = new Set<ParentCategoryKey>();
  for (const [pattern, tag] of NAME_KEYWORDS) {
    if (pattern.test(String(d.name ?? "")) && !out.has(tag)) unconfirmed.add(tag);
  }

  const order = (a: ParentCategoryKey, b: ParentCategoryKey) => PARENT_CATEGORY_KEYS.indexOf(a) - PARENT_CATEGORY_KEYS.indexOf(b);
  return { public: [...out].sort(order), unconfirmed: [...unconfirmed].sort(order) };
}

export function isParentCategoryKey(value: unknown): value is ParentCategoryKey {
  return typeof value === "string" && (PARENT_CATEGORY_KEYS as readonly string[]).includes(value);
}

/** `?tags=` → known keys, deduped, bounded. Unknown tokens are dropped. */
export function parseParentCategoryParam(raw: unknown): ParentCategoryKey[] {
  const text = Array.isArray(raw) ? raw.filter((v) => typeof v === "string").join(",") : typeof raw === "string" ? raw : "";
  const keys = text
    .slice(0, 600)
    .split(",")
    .map((part) => part.trim())
    .filter(isParentCategoryKey);
  return [...new Set(keys)].slice(0, 12);
}

export function parentCategoryParam(keys: readonly ParentCategoryKey[]): string | undefined {
  const clean = parseParentCategoryParam(keys.join(","));
  return clean.length ? clean.join(",") : undefined;
}

/** Every selected category must be public for this listing. */
export function listingMatchesParentCategories(d: ParentCategoryInput, selected: readonly ParentCategoryKey[]): boolean {
  if (!selected.length) return true;
  const have = new Set(listingParentCategories(d).public);
  return selected.every((key) => have.has(key));
}
