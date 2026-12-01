/**
 * Listing suppression (migration 0239): rows hidden from parents without deleting
 * or editing them. Reasons are fixed tokens; `duplicate_of:<listing id>` names the
 * row that stays public.
 */

export const SUPPRESSION_REASONS = [
  "closed_or_historic",
  "non_registry_source",
  "not_childcare",
  "placeholder_postal",
] as const;

export type SuppressionReasonCode = (typeof SUPPRESSION_REASONS)[number] | "duplicate_of";

export type ParsedSuppressionReason = { code: SuppressionReasonCode; keeperId: string | null };

const DUPLICATE_RE = /^duplicate_of:([^\s']+)$/;

/** Null for a value the table check constraint would refuse. */
export function parseSuppressionReason(raw: string | null | undefined): ParsedSuppressionReason | null {
  const value = String(raw ?? "").trim();
  if (!value) return null;
  if ((SUPPRESSION_REASONS as readonly string[]).includes(value)) {
    return { code: value as SuppressionReasonCode, keeperId: null };
  }
  const dup = DUPLICATE_RE.exec(value);
  if (dup) return { code: "duplicate_of", keeperId: dup[1] };
  return null;
}

const LABELS: Record<SuppressionReasonCode, { en: string; fr: string }> = {
  closed_or_historic: { en: "Closed or no longer licensed", fr: "Fermé ou plus titulaire d’un permis" },
  non_registry_source: { en: "Not from a government licence list", fr: "Ne vient pas d’une liste officielle de permis" },
  not_childcare: { en: "Not a child care service", fr: "Pas un service de garde" },
  placeholder_postal: { en: "Placeholder postal code", fr: "Code postal fictif" },
  duplicate_of: { en: "Duplicate of another listing", fr: "Doublon d’une autre fiche" },
};

/** Admin wording for one reason. The keeper id is added for duplicates. */
export function suppressionReasonLabel(raw: string | null | undefined, locale: "en" | "fr" = "en"): string {
  const parsed = parseSuppressionReason(raw);
  if (!parsed) return locale === "fr" ? "Masqué" : "Hidden";
  const base = LABELS[parsed.code][locale];
  return parsed.keeperId ? `${base} (${parsed.keeperId})` : base;
}

/** Listing ids are catalogue tokens: trimmed, bounded, no whitespace or quotes. */
export function cleanSuppressionListingId(raw: unknown): string {
  const value = String(raw ?? "").trim();
  if (!value || value.length > 120 || /[\s'"]/.test(value)) return "";
  return value;
}
