import type { Sql } from "@/lib/db";
import { mapChild, type ChildRow } from "@/lib/child-profile";
import { revealChildHealth } from "@/lib/child-health-crypto";
import { hideChildCare } from "@/lib/second-factor-policy";
import { ENROLLED_BOOKING_STATUSES } from "@/lib/review-gate";
import { decideStaffArea } from "@/lib/staff-permissions";
import { listMemberGrants, listOwnedDaycareIds } from "@/lib/server/centre-access";
import type { Child } from "@/lib/types";

/** One booking a centre login is looking at. The child id is the one read from that booking. */
export type CentreChildFileRef = {
  childId: string | null;
  daycareId: string;
  parentUserId: string | null;
  status: string | null;
};

const ENROLLED = new Set<string>(ENROLLED_BOOKING_STATUSES);

export function centreChildFileKey(childId: string, daycareId: string): string {
  return `${childId}\u0000${daycareId}`;
}

/** Centres where this login passes the children view check. No admin shortcut. */
async function childrenViewDaycareIds(sql: Sql, userId: string): Promise<Set<string>> {
  const [owned, memberships] = await Promise.all([listOwnedDaycareIds(sql, userId), listMemberGrants(sql, userId)]);
  const ids = new Set<string>(owned);
  for (const membership of memberships) {
    const gate = decideStaffArea({ ownsTarget: false, membership, hasOtherCentre: false, area: "children", need: "view" });
    if (gate.ok) ids.add(membership.daycareId);
  }
  return ids;
}

/**
 * Centres and children whose care file this login may open: the children
 * view grant at that centre, and the provider health-file second factor.
 * Inbox or request access alone is not enough. Callers still need an enrolled
 * booking and the parent's share for each child.
 */
export async function centreChildFileScope(sql: Sql, userId: string): Promise<Set<string>> {
  const ids = await childrenViewDaycareIds(sql, userId);
  if (!ids.size) return ids;
  const { healthAccessDecision } = await import("@/lib/server/second-factor");
  const gate = await healthAccessDecision(userId, "provider");
  return gate.redact ? new Set<string>() : ids;
}

/**
 * Full care files for the bookings a centre login may open, keyed by
 * centreChildFileKey. A file needs the children view grant at the booking's
 * centre, an enrolled booking, the parent's share with that centre, the child
 * to belong to the booking's parent. Without the provider second factor the file
 * keeps only the child's name and birthday (#1210). The child
 * row is read joined to the share, so a file is only returned for the exact
 * child and centre that passed.
 */
export async function loadCentreChildFiles(
  sql: Sql,
  userId: string,
  refs: readonly CentreChildFileRef[],
): Promise<Map<string, Child>> {
  const files = new Map<string, Child>();
  const enrolled = refs.filter(
    (ref): ref is CentreChildFileRef & { childId: string; parentUserId: string } =>
      Boolean(ref.childId && ref.parentUserId && ref.daycareId && ref.status && ENROLLED.has(ref.status)),
  );
  if (!enrolled.length) return files;
  const scope = await childrenViewDaycareIds(sql, userId);
  const wanted = enrolled.filter((ref) => scope.has(ref.daycareId));
  if (!wanted.length) return files;
  // #1210: past the email-code grace the file still names the child (name, birthday) and every care
  // field is cleared. Nothing else in the file is returned until the second factor is done.
  const { healthAccessDecision } = await import("@/lib/server/second-factor");
  const locked = (await healthAccessDecision(userId, "provider", { seesHealth: true })).redact;
  const rows = await sql.query<ChildRow & { owner_id: string; share_daycare_id: string }>(
    `select c.id, c.user_id as owner_id, s.daycare_id as share_daycare_id,
            c.name, c.preferred_name, c.birthdate, c.allergies, c.epi_pen, c.medical_notes, c.medications,
            c.doctor_name, c.doctor_phone, c.foods_like, c.foods_avoid, c.diet, c.likes, c.comfort_item, c.nap_routine,
            c.toilet, c.home_language, c.soothes, c.fears, c.emergency_name, c.emergency_phone, c.pickup_people,
            c.photo_ok, c.sunscreen_ok, c.notes, c.immunization_status, c.immunization_note, c.home_address
     from child_profile_shares s
     join children c on c.id = s.child_id
     where s.shared = 1
       and s.child_id = any($1::text[])
       and s.daycare_id = any($2::text[])`,
    [[...new Set(wanted.map((ref) => ref.childId))], [...new Set(wanted.map((ref) => ref.daycareId))]],
  );
  const byKey = new Map(rows.map((row) => [centreChildFileKey(row.id, row.share_daycare_id), row]));
  for (const ref of wanted) {
    const key = centreChildFileKey(ref.childId, ref.daycareId);
    const row = byKey.get(key);
    if (!row || row.owner_id !== ref.parentUserId) continue;
    const { owner_id: _owner, share_daycare_id: _share, ...child } = row;
    const file = mapChild(revealChildHealth(child));
    files.set(key, locked ? hideChildCare(file) : file);
  }
  return files;
}
