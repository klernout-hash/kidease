/**
 * Who gets a notice email, and in which language.
 *
 * - Language: the recipient's saved language (profiles.locale), never the sender's.
 *   English and French have full mail copy. The other eight packs (src/lib/i18n/*.json)
 *   localize the subject and lead line from the bell titles; the rest of the mail stays
 *   English, the same "missing strings stay English" rule the app uses.
 * - Preferences: an alert category the recipient switched off stops the email too.
 */
import type { CopyKey } from "@/lib/copy";
import { isExtraLocale, loadExtraCopy } from "@/lib/extra-copy";
import { localeFromPreference, type ShippedLocale } from "@/lib/languages";
import type { AlertCategory } from "@/lib/alert-push";
import { getSql } from "@/lib/db";

type Sql = Awaited<ReturnType<typeof getSql>>;

export async function savedLocale(sql: Sql, userId: string | null | undefined): Promise<ShippedLocale> {
  const id = String(userId || "").trim();
  if (!id) return "en";
  const rows = await sql<{ locale: string | null; locale_chosen: boolean | number | null }>`
    select locale, locale_chosen from profiles where user_id = ${id} limit 1
  `.catch(() => [] as { locale: string | null; locale_chosen: boolean | number | null }[]);
  // A default profile value is not a choice (same rule as recipientLocale in notification-routing).
  const chosen = rows[0]?.locale_chosen === true || rows[0]?.locale_chosen === 1;
  if (!chosen) return "en";
  const raw = String(rows[0]?.locale || "").trim().toLowerCase();
  return localeFromPreference(raw.startsWith("fr") ? "fr" : raw);
}

/** English or French mail copy for a saved language. */
export function mailBaseLocale(locale: ShippedLocale): "en" | "fr" {
  return locale === "fr" ? "fr" : "en";
}

/**
 * A bell title from a language pack, filled with {name}. Null for English and French
 * (they have their own mail copy) and when the pack has no line for that key.
 */
export async function packLine(locale: ShippedLocale, key: CopyKey, vars: { name?: string | null } = {}): Promise<string | null> {
  if (!isExtraLocale(locale)) return null;
  const pack = await loadExtraCopy(locale).catch(() => null);
  const line = pack?.[key];
  if (!line) return null;
  return line.replaceAll("{name}", String(vars.name || "").trim() || "KidEase");
}

/** False when the recipient turned this alert category off. Missing rows mean on. */
export async function emailAllowed(userId: string | null | undefined, category: AlertCategory): Promise<boolean> {
  const id = String(userId || "").trim();
  if (!id) return true;
  const { readAlertPrefs } = await import("./alert-dispatch");
  const prefs = await readAlertPrefs(id).catch(() => null);
  return prefs ? prefs[category] !== false : true;
}
