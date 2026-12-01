/** Pure helpers for the KidEase Help text bridge. No database. */

import { secureRandom, secureRandomHex } from "./secure-random.ts";

export const LIVE_CHAT_AGENT_LABEL = "Kyle · KidEase Live Support";

export function normalizeChatPhone(raw: string | null | undefined): string {
  const digits = String(raw || "").replace(/\D/g, "");
  if (digits.length === 10) return `+1${digits}`;
  if (digits.length === 11 && digits.startsWith("1")) return `+${digits}`;
  if (digits.length >= 8 && digits.length <= 15) return `+${digits}`;
  return "";
}

export function liveChatAgentPhone(env: Record<string, string | undefined> = process.env): string {
  return normalizeChatPhone(env.LIVE_CHAT_AGENT_PHONE || env.ADMIN_SMS || env.SUPPORT_ALERT_PHONE);
}

/** Return the one distinct ticket code in the text. No code, or two different codes, match nothing. */
export function ticketCodeFromSms(body: string): string | null {
  const codes = new Set(Array.from(String(body || "").matchAll(/#?\s*KE-(\d{3,6})\b/gi), (match) => `KE-${match[1]}`));
  return codes.size === 1 ? codes.values().next().value ?? null : null;
}

export function agentReplyText(body: string): string {
  const stripped = String(body || "")
    .replace(/#?\s*KE-\d{3,6}\b/gi, " ")
    .replace(/\s+/g, " ")
    .trim();
  return stripped.slice(0, 1000);
}

/** Only the configured support phone can write into a help thread. Other texts stay out of chat. */
export function liveAgentSmsDecision(
  from: string | null | undefined,
  body: string,
  agentPhone = liveChatAgentPhone(),
): { route: boolean; code: string | null } {
  const agent = normalizeChatPhone(agentPhone);
  if (!agent || normalizeChatPhone(from) !== agent) {
    return { route: false, code: null };
  }
  return { route: true, code: ticketCodeFromSms(body) };
}

export function liveChatSmsBody(input: { code: string; name: string; page: string; message: string }): string {
  const name = input.name.replace(/\s+/g, " ").trim().slice(0, 40) || "Guest";
  const page = input.page.replace(/\s+/g, " ").trim().slice(0, 80) || "/";
  const message = input.message.replace(/\s+/g, " ").trim().slice(0, 320) || "(no message)";
  return `[KidEase Chat #${input.code}] From ${name} (${page}): "${message}" — Start your reply with #${input.code} to message them live in chat. Texts with no code are dropped.`;
}

export function randomTicketCode(rand: () => number = secureRandom): string {
  const n = 1000 + Math.floor(rand() * 9000);
  return `KE-${n}`;
}

export function randomSessionToken(): string {
  return secureRandomHex(18);
}
