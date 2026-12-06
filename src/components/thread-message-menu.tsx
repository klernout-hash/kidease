import { useRef, useState, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Copy, Ellipsis, Pencil, Reply, Trash2 } from "lucide-react";
import { toast } from "sonner";
import { SafetyReportButton } from "@/components/safety-actions";
import { MESSAGE_REACTIONS, messagePermissions, nextReaction } from "@/lib/message-actions";
import { messagingCopy } from "@/lib/native-feel-copy";
import { changeMessage } from "@/lib/server/message-actions";
import { useCopy } from "@/lib/use-copy";
import { useLongPress } from "@/lib/use-long-press";
import type { Message } from "@/lib/types";

export function ThreadMessageMenu({ message, mine, conversationId, blocked, onReply, onChanged, children }: {
  message: Message;
  mine: boolean;
  conversationId: string;
  blocked: boolean;
  onReply?: () => void;
  onChanged?: () => void;
  children: ReactNode;
}) {
  const { locale } = useCopy();
  const copy = messagingCopy(locale);
  const [mode, setMode] = useState<"menu" | "edit" | null>(null);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const [position, setPosition] = useState({ left: 0, top: 0, width: 0 });
  const bubble = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const focusComposer = useRef(false);
  function open() {
    const rect = bubble.current?.getBoundingClientRect();
    if (!rect) return;
    const width = Math.min(innerWidth - 24, Math.max(rect.width, 236));
    const edge = mine ? rect.right - width : rect.left;
    setPosition({
      left: Math.min(innerWidth - width - 12, Math.max(12, edge)),
      top: Math.max(12, Math.min(rect.top - 52, innerHeight - Math.min(rect.height, 180) - 248)),
      width,
    });
    setMode("menu");
  }
  const press = useLongPress(open);
  const permissions = messagePermissions({ ...message, mine: message.own === true, blocked });
  const canChange = message.own !== undefined && Boolean(onChanged);
  async function mutate(action: { action: "react" | "unreact"; emoji: string } | { action: "edit"; body: string } | { action: "unsend" }) {
    setBusy(true);
    try {
      const result = await changeMessage({ data: { conversationId, messageId: message.id, ...action } });
      if (!result.ok) { toast.error(copy.failed); return; }
      setMode(null);
      onChanged?.();
    } catch {
      toast.error(copy.failed);
    } finally {
      setBusy(false);
    }
  }
  return (
    <div ref={bubble} className="ke-message-menu-anchor relative" {...press}>
      {children}
      <button ref={trigger} type="button" className="ke-message-more" aria-label={copy.actions} aria-haspopup="dialog"
        onClick={open} onKeyDown={(event) => {
          if (event.key === "ContextMenu" || (event.shiftKey && event.key === "F10")) {
            event.preventDefault();
            open();
          }
        }}>
        <Ellipsis size={18} aria-hidden />
      </button>
      <Dialog.Root open={mode !== null} onOpenChange={(show) => { if (!show) setMode(null); }}>
        <Dialog.Portal>
          <Dialog.Overlay className="ke-safe-x ke-message-menu-overlay fixed inset-0 z-[90] bg-bg/50 backdrop-blur-[6px]" />
          <Dialog.Content aria-describedby={undefined} data-ke="message-menu" className="ph-no-capture ke-message-menu fixed z-[91] flex max-h-[85dvh] flex-col gap-2 overflow-auto p-1"
            data-mine={mine} style={position}
            onCloseAutoFocus={(event) => {
              event.preventDefault();
              if (!focusComposer.current) trigger.current?.focus();
              focusComposer.current = false;
            }}>
            <Dialog.Title className="sr-only">{copy.actions}</Dialog.Title>
            {mode === "edit" ? (
              <form className="space-y-2 rounded-xl bg-bg p-3 shadow-lg" onSubmit={(event) => {
                event.preventDefault();
                void mutate({ action: "edit", body });
              }}>
                <label className="block text-sm">{copy.edit}
                  <textarea autoFocus value={body} onChange={(event) => setBody(event.target.value)} className="mt-1 min-h-24 w-full rounded-lg border border-border p-2" maxLength={5000} />
                </label>
                <button type="submit" disabled={busy || !body.trim()} className="min-h-11 rounded-full bg-primary px-4 text-primary-fg">{copy.save}</button>
              </form>
            ) : (
              <>
                {canChange && permissions.react ? (
                  <div className="flex rounded-full bg-bg px-1 shadow-lg" data-ke="message-reactions">
                    {MESSAGE_REACTIONS.map((emoji) => (
                      <button key={emoji} type="button" aria-pressed={message.reactions?.some((r) => r.mine && r.emoji === emoji) ?? false}
                        disabled={busy} className="min-h-11 min-w-11 rounded-full text-xl aria-pressed:bg-surface-2"
                        onClick={() => {
                          const previous = message.reactions?.find((reaction) => reaction.mine)?.emoji;
                          void mutate({ action: nextReaction(previous, emoji) === null ? "unreact" : "react", emoji });
                        }}>{emoji}</button>
                    ))}
                  </div>
                ) : null}
                <p aria-hidden className="ke-thread-bubble max-h-40 overflow-auto shadow-lg" data-own={mine}>{message.body}</p>
                <div className="ke-message-menu-items min-w-44 overflow-hidden rounded-xl bg-bg px-2 shadow-lg">
                  {onReply ? <button type="button" onClick={() => { focusComposer.current = true; setMode(null); window.setTimeout(onReply, 0); }}><Reply size={16} />{copy.reply}</button> : null}
                  <button type="button" onClick={() => {
                    void navigator.clipboard.writeText(message.body).then(() => setMode(null)).catch(() => toast.error(copy.failed));
                  }}><Copy size={16} />{copy.copy}</button>
                  {canChange && permissions.edit ? <button type="button" onClick={() => { setBody(message.body); setMode("edit"); }}><Pencil size={16} />{copy.edit}</button> : null}
                  {canChange && permissions.unsend ? <button type="button" className="text-danger" disabled={busy} onClick={() => void mutate({ action: "unsend" })}><Trash2 size={16} />{copy.unsend}</button> : null}
                  {!mine && !message.own ? <SafetyReportButton target="thread" conversationId={conversationId} compact /> : null}
                </div>
              </>
            )}
          </Dialog.Content>
        </Dialog.Portal>
      </Dialog.Root>
    </div>
  );
}
