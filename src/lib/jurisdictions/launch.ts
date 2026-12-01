/**
 * Launch gate. A country can go live only when every owner fact is filled,
 * its legal pack is no longer a draft, and its payment rail is honest.
 * scripts/jurisdictions.test.mjs fails CI for any `launch: true` country
 * with a blocker.
 */
import { TODO_OWNER, type CountryJurisdiction, type OfficerContact } from "./types.ts";

export type LaunchBlocker = { field: string; why: string };

export function isOwnerPlaceholder(value: string | null | undefined): boolean {
  const v = String(value ?? "").trim();
  return v === TODO_OWNER || v.includes(TODO_OWNER);
}

/** An officer is publishable when no required field is a placeholder. */
export function officerPublishable(officer: OfficerContact): boolean {
  return !(["name", "email", "address", "phone"] as const).some((k) => isOwnerPlaceholder(officer[k]));
}

export function launchBlockers(j: CountryJurisdiction): LaunchBlocker[] {
  const out: LaunchBlocker[] = [];
  if (isOwnerPlaceholder(j.contractingEntity.legalName)) {
    out.push({ field: "contractingEntity.legalName", why: "No contracting entity named yet." });
  }
  for (const o of j.officers) {
    for (const k of ["name", "email", "address", "phone"] as const) {
      if (o.requiredForLaunch && isOwnerPlaceholder(o[k])) {
        out.push({ field: `officers.${o.role}.${k}`, why: `${o.role} ${k} is ${TODO_OWNER}.` });
      }
    }
  }
  if (j.draft) out.push({ field: "draft", why: "Legal text not reviewed by local counsel." });
  if (!j.childcareRegulation.sourced) out.push({ field: "childcareRegulation", why: "Childcare rules not sourced." });
  if (!j.payments.available) out.push({ field: "payments", why: `${j.payments.processor} not built.` });
  return out;
}
