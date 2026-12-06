import { useCallback, useRef, useState, type Dispatch, type SetStateAction } from "react";
import { hapticError, hapticLight } from "@/lib/native";
import { withReplyQuote, type PendingMessage } from "@/lib/message-groups";

import { interpretSendResult, type MessageSendResult } from "@/lib/message-send-result";

/**
 * Messages-style sending for a thread: the bubble shows at once as
 * "Sending…", the box clears, a light tap on send, then the stored message
 * replaces it after `afterSend` reloads the thread. A network failure keeps
 * the bubble as "Not sent. Tap to try again". A refusal (blocked, empty)
 * puts the text back in the box with the error, as before.
 *
 * Nothing about the request changes: the same server function gets the same
 * body (a reply carries a "> quote" first line), so encryption at rest and
 * the data flow stay as they are.
 */
export function useThreadSend(input: {
  /** The open thread. Pending bubbles stay with the thread they were sent in. */
  threadKey: string;
  send: (body: string) => Promise<unknown>;
  afterSend: () => Promise<unknown> | void;
  setBody: Dispatch<SetStateAction<string>>;
  setError: (error: string) => void;
  failedText: string;
}) {
  const [pending, setPending] = useState<Array<PendingMessage & { thread: string }>>([]);
  const [replyTo, setReplyTo] = useState<{ name: string; text: string } | null>(null);
  const [refusal, setRefusal] = useState<{ thread: string; result: MessageSendResult } | null>(null);
  const seq = useRef(0);
  const live = useRef(input);
  live.current = input;

  const deliver = useCallback(async (id: string, body: string, typed: string) => {
    const { threadKey, send, afterSend, setBody, setError, failedText } = live.current;
    try {
      const res = await send(body);
      const result = interpretSendResult(res);
      if (result.status !== "sent") {
        setPending((rows) => rows.filter((row) => row.id !== id));
        if (live.current.threadKey !== threadKey) return;
        setBody((draft) => draft || typed);
        if (result.status === "blocked" || result.status === "paused") setRefusal({ thread: threadKey, result });
        else setError(typeof res === "object" && res && "error" in res && typeof res.error === "string" ? res.error : failedText);
        void hapticError();
        return;
      }
      if (live.current.threadKey !== threadKey) {
        setPending((rows) => rows.filter((row) => row.id !== id));
        return;
      }
      void hapticLight();
      try {
        await afterSend();
      } finally {
        setPending((rows) => rows.filter((row) => row.id !== id));
      }
    } catch (err) {
      setPending((rows) => rows.map((row) => (row.id === id ? { ...row, state: "failed" as const } : row)));
      if (live.current.threadKey === threadKey) setError(err instanceof Error && err.message ? err.message : failedText);
      void hapticError();
    }
  }, []);

  const submit = useCallback(
    (typed: string) => {
      const text = typed.trim();
      if (!text) return;
      const body = withReplyQuote(text, replyTo?.text ?? "");
      seq.current += 1;
      const id = `local-${Date.now()}-${seq.current}`;
      const thread = live.current.threadKey;
      setPending((rows) => [...rows, { id, thread, body, createdAt: new Date().toISOString(), state: "sending" }]);
      live.current.setBody("");
      live.current.setError("");
      setReplyTo(null);
      void deliver(id, body, typed);
    },
    [deliver, replyTo],
  );

  const retry = useCallback(
    (id: string) => {
      const row = pending.find((item) => item.id === id);
      if (!row || row.state !== "failed") return;
      setPending((rows) => rows.map((item) => (item.id === id ? { ...item, state: "sending" as const } : item)));
      live.current.setError("");
      void deliver(id, row.body, row.body);
    },
    [deliver, pending],
  );

  const shown: PendingMessage[] = pending.filter((row) => row.thread === input.threadKey);
  return {
    pending: shown, submit, retry, replyTo, setReplyTo,
    refusal: refusal?.thread === input.threadKey ? refusal.result : undefined,
    clearBlocked: () => setRefusal((current) => current?.result.status === "blocked" ? null : current),
  };
}
