import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/**
 * Parent ↔ daycare message bodies, encrypted at rest (AES-256-GCM).
 *
 * Kyle, 30 Nov 2026: messages are encrypted in transit (TLS) and at rest. Only
 * that parent and that daycare read them. Admin opens a thread only after it is
 * reported, and every opening is audit-logged. This is not end-to-end: the
 * server holds the key so it can send email and SMS notices.
 *
 * Same pattern as `child-health-crypto.ts`, with its own key so a message key
 * rotation never touches health notes:
 * - `MESSAGE_BODY_KEY`: 32 bytes, as 64 hex characters or standard base64.
 * - Unset: bodies are stored as plaintext, exactly as before this change.
 * - Rows written before the key was set stay readable (no prefix = plaintext)
 *   and are sealed the next time a participant opens the thread.
 * - A sealed row read without the key shows as an empty string. Ciphertext is
 *   never sent to a screen, an email, or a log.
 */
const PREFIX = "km1:";
// A string, not a Buffer: this module is reachable from client bundles in dev,
// where `Buffer` does not exist. Buffers are only built inside the functions.
const AAD_TEXT = "kidease:messages:v1";

export const MESSAGE_BODY_KEY_ENV = "MESSAGE_BODY_KEY";

/** 32-byte key from MESSAGE_BODY_KEY, or null when unset or not 32 bytes. */
export function messageBodyKey(env: NodeJS.ProcessEnv = process.env): Buffer | null {
  const raw = String(env[MESSAGE_BODY_KEY_ENV] || "").trim();
  if (!raw) return null;
  const buf = /^[0-9a-fA-F]{64}$/.test(raw) ? Buffer.from(raw, "hex") : Buffer.from(raw, "base64");
  return buf.length === 32 ? buf : null;
}

export function isSealedMessageBody(value: unknown): boolean {
  return typeof value === "string" && value.startsWith(PREFIX);
}

/** Encrypt one message body. Without a key the body is stored as it is today. */
export function sealMessageBody(value: string | null | undefined, env: NodeJS.ProcessEnv = process.env): string {
  const text = String(value ?? "");
  if (!text || text.startsWith(PREFIX)) return text;
  const key = messageBodyKey(env);
  if (!key) return text;
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  cipher.setAAD(Buffer.from(AAD_TEXT, "utf8"));
  const enc = Buffer.concat([cipher.update(text, "utf8"), cipher.final()]);
  const tag = cipher.getAuthTag();
  return PREFIX + Buffer.concat([iv, tag, enc]).toString("base64url");
}

/** Decrypt one stored body. Plaintext (older rows) passes through unchanged. */
export function openMessageBody(value: string | null | undefined, env: NodeJS.ProcessEnv = process.env): string {
  const text = String(value ?? "");
  if (!text.startsWith(PREFIX)) return text;
  const key = messageBodyKey(env);
  if (!key) return "";
  try {
    const raw = Buffer.from(text.slice(PREFIX.length), "base64url");
    if (raw.length < 28) return "";
    const iv = raw.subarray(0, 12);
    const tag = raw.subarray(12, 28);
    const enc = raw.subarray(28);
    const decipher = createDecipheriv("aes-256-gcm", key, iv);
    decipher.setAAD(Buffer.from(AAD_TEXT, "utf8"));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(enc), decipher.final()]).toString("utf8");
  } catch {
    return "";
  }
}

/** Rows read with a `body` column, opened in place. Other fields are untouched. */
export function openMessageRows<T extends { body?: string | null }>(rows: readonly T[], env?: NodeJS.ProcessEnv): T[] {
  return rows.map((row) => ("body" in row ? { ...row, body: openMessageBody(row.body, env) } : row));
}

/**
 * Lazy migration: which rows of a thread a participant just read are still
 * plaintext and can be sealed now. Empty when no key is configured.
 */
export function messageRowsToSeal<T extends { id: string; body?: string | null }>(
  rows: readonly T[],
  env: NodeJS.ProcessEnv = process.env,
): Array<{ id: string; plain: string; sealed: string }> {
  if (!messageBodyKey(env)) return [];
  const out: Array<{ id: string; plain: string; sealed: string }> = [];
  for (const row of rows) {
    const plain = String(row.body ?? "");
    if (!plain || plain.startsWith(PREFIX)) continue;
    out.push({ id: row.id, plain, sealed: sealMessageBody(plain, env) });
  }
  return out;
}

/** Case-insensitive search over opened bodies. SQL `ilike` cannot see inside sealed rows. */
export function messageBodyMatches(stored: string | null | undefined, needle: string, env?: NodeJS.ProcessEnv): boolean {
  const query = String(needle || "").trim().toLowerCase();
  if (!query) return false;
  return openMessageBody(stored, env).toLowerCase().includes(query);
}
