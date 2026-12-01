/**
 * What a "mail not sent" stub may print. Local dev (no VERCEL_ENV) keeps the full
 * text so the developer can read it. On Vercel (production or preview, which can
 * hold real families) the log never carries the recipient, the subject, or the body:
 * those can hold names, emails, child details, and message text.
 */
export function maskEmail(value: string | null | undefined): string {
  const text = String(value ?? "").trim();
  const at = text.lastIndexOf("@");
  if (at < 1) return text ? "[redacted]" : "";
  return `***@${text.slice(at + 1).toLowerCase()}`;
}

export function mailStubLogArgs(
  input: { to: string | null | undefined; subject?: string | null; text?: string | null; replyTo?: string | null },
  env: Record<string, string | undefined> = typeof process !== "undefined" ? process.env : {},
): unknown[] {
  const onVercel = Boolean(String(env.VERCEL_ENV || "").trim());
  if (!onVercel) {
    const args: unknown[] = [input.to, input.subject ?? ""];
    if (input.replyTo) args.push("reply_to", input.replyTo);
    args.push("\n", input.text ?? "");
    return args;
  }
  return [`to=${maskEmail(input.to)}`, `subject_chars=${String(input.subject ?? "").length}`, `body_chars=${String(input.text ?? "").length}`];
}
