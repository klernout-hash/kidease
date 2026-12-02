import type { Sql } from "@/lib/db";
import { daycareIdsForArea } from "@/lib/server/centre-access";
import { ENROLLED_BOOKING_STATUSES } from "@/lib/review-gate";
import type { SpotRequest } from "@/lib/types";

/**
 * Child health on a centre-side booking (birth date, allergies, EpiPen, the child file)
 * goes only to people who can view the children area at that centre, and only for a
 * child the parent shared with that centre on an accepted or active enrolment.
 */
export const REQUEST_HEALTH_STATUSES: string[] = [...ENROLLED_BOOKING_STATUSES];

export function childHealthCentreIds(sql: Sql, userId: string): Promise<string[]> {
  return daycareIdsForArea(sql, userId, "children", "view");
}

/** Boolean SQL for one booking row. Placeholders bind the centre ids and REQUEST_HEALTH_STATUSES. */
export function requestHealthSql(booking: string, centresParam: string, statusesParam: string): string {
  return `(
    ${booking}.child_id is not null
    and ${booking}.daycare_id = any(${centresParam}::text[])
    and ${booking}.status = any(${statusesParam}::text[])
    and exists (
      select 1 from child_profile_shares s
      where s.child_id = ${booking}.child_id
        and s.daycare_id = ${booking}.daycare_id
        and s.shared = 1
    )
  )`;
}

export function sqlFlag(value: unknown): boolean {
  return value === true || value === 1 || value === "t" || value === "true";
}

export function withoutRequestHealth<T extends Pick<SpotRequest, "birthdate" | "allergies" | "epiPen" | "child">>(
  row: T,
): T {
  return { ...row, birthdate: null, allergies: "", epiPen: false, child: null };
}
