import { deskSecondFactorMissing, isDeskPerson, mfaAllDesksEnabled } from "@/lib/desk-mfa";

export class DeskSecondFactorError extends Error {
  readonly status = 401;
  constructor() {
    super("Two-factor verification required");
    this.name = "DeskSecondFactorError";
  }
}

const CACHE_MS = 60_000;
const deskCache = new Map<string, { desk: boolean; at: number }>();

/** Owner, active staff, or admin. Cached for a minute per server instance. */
export async function isDeskUser(userId: string): Promise<boolean> {
  const id = String(userId || "").trim();
  if (!id) return false;
  const hit = deskCache.get(id);
  if (hit && Date.now() - hit.at < CACHE_MS) return hit.desk;
  const { getSql } = await import("@/lib/db");
  const sql = await getSql();
  const [owned, member, admin] = await Promise.all([
    sql<{ ok: number }>`select 1 as ok from provider_daycares where user_id = ${id} limit 1`.catch(() => []),
    sql<{ ok: number }>`select 1 as ok from centre_members where user_id = ${id} and status = 'active' limit 1`.catch(() => []),
    import("@/lib/server/roles")
      .then((mod) => mod.resolveAdminAccess(id))
      .then((access) => access.ok)
      .catch(() => false),
  ]);
  const desk = isDeskPerson({ ownsCentre: owned.length > 0, activeMember: member.length > 0, admin });
  if (deskCache.size > 2000) deskCache.clear();
  deskCache.set(id, { desk, at: Date.now() });
  return desk;
}

/** True when the flag is on, this is a desk person, and this session has no second factor yet. */
export async function deskSecondFactorRequired(userId: string): Promise<boolean> {
  if (!mfaAllDesksEnabled()) return false;
  const desk = await isDeskUser(userId);
  if (!desk) return false;
  const { isCurrentUserTwoFactorVerified } = await import("@/lib/server/two-factor.server");
  let verified = false;
  try {
    verified = isCurrentUserTwoFactorVerified(userId);
  } catch {
    verified = false;
  }
  return deskSecondFactorMissing({ flagOn: true, deskPerson: desk, verified });
}

/** authMiddleware hook. A no-op (no query) while FEATURE_MFA_ALL_DESKS is off. */
export async function enforceDeskSecondFactor(userId: string): Promise<void> {
  if (!mfaAllDesksEnabled()) return;
  if (await deskSecondFactorRequired(userId)) throw new DeskSecondFactorError();
}
