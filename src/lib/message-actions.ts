export const MESSAGE_REACTIONS = ["😊", "❤️", "👍", "👏", "🤣"] as const;
export type MessageEmoji = (typeof MESSAGE_REACTIONS)[number];

export const EDIT_WINDOW_MS = 15 * 60_000;
export const UNSEND_WINDOW_MS = 10 * 60_000;
export const MAX_MESSAGE_EDITS = 5;

export function messagePermissions(input: {
  kind: string;
  createdAt: string;
  mine: boolean;
  deleted?: boolean;
  locked?: boolean;
  blocked?: boolean;
  editCount?: number;
}, now = Date.now()) {
  const age = now - Date.parse(input.createdAt);
  const chat = input.kind === "chat" && !input.deleted && !input.blocked;
  const own = chat && input.mine && age >= 0;
  return {
    react: chat,
    edit: own && age < EDIT_WINDOW_MS && (input.editCount ?? 0) < MAX_MESSAGE_EDITS,
    unsend: own && age < UNSEND_WINDOW_MS && !input.locked,
  };
}

export function nextReaction(previous: string | undefined, emoji: string): MessageEmoji | null | undefined {
  if (!MESSAGE_REACTIONS.some((allowed) => allowed === emoji)) return undefined;
  return previous === emoji ? null : emoji as MessageEmoji;
}
