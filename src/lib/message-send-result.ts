export type MessageSendResult =
  | { status: "sent" }
  | { status: "blocked"; reason: string; reasons: string[] }
  | { status: "paused"; until?: string }
  | { status: "failed" };

export function interpretSendResult(result: unknown): MessageSendResult {
  if (!result || typeof result !== "object") return { status: "failed" };
  const row = result as Record<string, unknown>;
  if (row.paused === true || row.status === "paused") {
    const until = row.pausedUntil ?? row.until;
    return { status: "paused", until: typeof until === "string" ? until : undefined };
  }
  if (row.held === true || row.status === "blocked") {
    const reasons = Array.isArray(row.reasons) ? row.reasons.filter((reason): reason is string => typeof reason === "string") : [];
    return { status: "blocked", reason: typeof row.reason === "string" ? row.reason : (reasons[0] ?? ""), reasons };
  }
  if (row.ok === true || row.status === "sent") return { status: "sent" };
  return { status: "failed" };
}
