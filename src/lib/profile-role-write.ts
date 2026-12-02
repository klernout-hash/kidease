/**
 * First-sign-in role write without the profiles_pkey race (KIDEASE-5).
 *
 * The login page and RoleBoot can both save the role in the same second for a
 * brand-new account. Both read "no profile", both inserted, and the second hit
 * `duplicate key value violates unique constraint "profiles_pkey"`. The insert
 * is now INSERT … ON CONFLICT DO NOTHING; the loser re-reads the row the winner
 * wrote and applies the normal role rules to it.
 *
 * Pure (storage is passed in), so scripts/sentry-issues-1201.test.mjs runs the
 * concurrent case in Node.
 */
import { isStaffRole, nextStoredRole, parseAppRole, type AppRole } from "./desks.ts";
import { roleFlipAllowed } from "./role-access.ts";

export type ProfileRoleRow = { role: string; created_at: string | Date | null };

export type ProfileRoleStore = {
  read(userId: string): Promise<ProfileRoleRow | null>;
  /** INSERT … ON CONFLICT (user_id) DO NOTHING. True when this call created the row. */
  insertIfAbsent(userId: string, role: AppRole): Promise<boolean>;
  update(userId: string, role: AppRole): Promise<void>;
};

export async function applyProfileRole(
  store: ProfileRoleStore,
  userId: string,
  requested: "parent" | "provider",
  options: { readOnly?: boolean; now?: number } = {},
): Promise<{ role: AppRole; previous: string | null }> {
  for (let attempt = 0; attempt < 2; attempt += 1) {
    const row = await store.read(userId);
    const prev = row?.role ?? null;
    if (options.readOnly) return { role: parseAppRole(prev), previous: prev };
    const created = row?.created_at ? new Date(row.created_at).getTime() : null;
    const ageMs = created != null && !Number.isNaN(created) ? (options.now ?? Date.now()) - created : null;
    const next = nextStoredRole(prev, requested);
    if (!prev) {
      if (await store.insertIfAbsent(userId, next)) return { role: next, previous: null };
      // Someone else created the row between our read and insert: read it again.
      continue;
    }
    const stored = parseAppRole(prev);
    if (isStaffRole(stored) || !roleFlipAllowed(prev, requested, ageMs)) {
      return { role: stored, previous: prev };
    }
    await store.update(userId, next);
    return { role: next, previous: prev };
  }
  const row = await store.read(userId);
  return { role: parseAppRole(row?.role ?? null), previous: row?.role ?? null };
}
