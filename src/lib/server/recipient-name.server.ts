import { getSqlWithin } from "../db.ts";

/**
 * The name on the account for this email address ("Amelia Wright"), or null when there is no
 * account or no name. Used only to write "Hi Amelia," in an email. Never throws.
 */
export async function recipientNameForEmail(email: string): Promise<string | null> {
  const key = String(email || "").trim().toLowerCase();
  if (!key.includes("@")) return null;
  try {
    const sql = await getSqlWithin(1500);
    const rows = await sql<{ name: string | null }>`
      select name from "user" where lower(email) = ${key} limit 1
    `.catch(() => []);
    const name = String(rows[0]?.name ?? "").trim();
    return name || null;
  } catch {
    return null;
  }
}
