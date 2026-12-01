import {
  ABUSE_LIMITS,
  exemptAddress,
  limitKey,
  limitSubject,
  type AbuseAction,
  type LimitRule,
} from "@/lib/abuse-limits";

/** 429 for a repeated action. The message is the plain-language copy in the person's language. */
export class ActionRateLimitedError extends Error {
  readonly status = 429;
  readonly code = "rate_limited";
  constructor(message: string) {
    super(message);
    this.name = "ActionRateLimitedError";
  }
}

type Take = (key: string, max: number, windowMs: number) => Promise<boolean> | boolean;

async function requestFacts(): Promise<{ address: string | null; french: boolean }> {
  try {
    const { getRequest } = await import("@tanstack/react-start/server");
    const req = getRequest();
    if (!req) return { address: null, french: false };
    const { clientAddress } = await import("@/lib/server/durable-limit");
    const referer = req.headers.get("referer") || "";
    const language = (req.headers.get("accept-language") || "").toLowerCase();
    let french = language.startsWith("fr");
    try {
      const path = new URL(referer).pathname;
      if (path === "/fr" || path.startsWith("/fr/")) french = true;
    } catch {
      /* no referer */
    }
    return { address: clientAddress(req.headers), french };
  } catch {
    return { address: null, french: false };
  }
}

async function waitCopy(french: boolean): Promise<string> {
  if (french) {
    const { fr } = await import("@/lib/copy-fr");
    return fr.actionRateLimited;
  }
  const { en } = await import("@/lib/copy-en");
  return en.actionRateLimited;
}

/**
 * Throws ActionRateLimitedError when this person or visitor has repeated the
 * action too often. Signed-in people are counted by account, guests by address
 * (local and CI addresses are never counted), and an email on a guest form is
 * counted too. A request from a local, CI, or missing address is not counted.
 * Uses the shared `rateLimit` table unless `take` is given.
 */
export async function assertActionAllowed(
  action: AbuseAction,
  who: { userId?: string | null; email?: string | null },
  options: { take?: Take; address?: string | null; french?: boolean; rules?: readonly LimitRule[] } = {},
): Promise<void> {
  const facts = options.address !== undefined && options.french !== undefined
    ? { address: options.address, french: options.french }
    : await requestFacts();
  const address = options.address !== undefined ? options.address : facts.address;
  // Local dev, CI, e2e and server-to-server calls (no visitor address) are never capped.
  if (exemptAddress(address)) return;
  const subjects = limitSubject({ userId: who.userId, email: who.email, address });
  if (!subjects.length) return;
  const take: Take =
    options.take ??
    (async (key, max, windowMs) => (await import("@/lib/server/durable-limit")).takeDurableLimit(key, max, windowMs));
  for (const rule of options.rules ?? ABUSE_LIMITS[action]) {
    for (const subject of subjects) {
      if (!(await take(limitKey(action, subject, rule), rule.max, rule.windowMs))) {
        console.warn(`[abuse-limit] ${action} capped`, subject.split(":")[0]);
        throw new ActionRateLimitedError(await waitCopy(options.french ?? facts.french));
      }
    }
  }
}
