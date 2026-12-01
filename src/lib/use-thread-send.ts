import { useCallback, useRef, useState } from "react";
import { hapticError, hapticLight } from "@/lib/native";
import { withReplyQuote, type PendingMessage } from "@/lib/message-groups";

type SendResult = { ok: true } | { ok: false; error: string };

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
  send: (body: string) => Promise<SendResult>;
  afterSend: () => Promise<unknown> | void;
  setBody: (body: string) => void;
  setError: (error: string) => void;
  failedText: string;
}) {
  const [pending, setPending] = useState<Array<PendingMessage & { thread: string }>>([]);
  const [replyTo, setReplyTo] = useState<{ name: string; text: string } | null>(null);
  const seq = useRef(0);
  const live = useRef(input);
  live.current = input;

  const deliver = useCallback(async (id: string, body: string, typed: string) => {
    const { send, afterSend, setBody, setError, failedText } = live.current;
    try {
      const res = await send(body);
      if (!res.ok) {
        setPending((rows) => rows.filter((row) => row.id !== id));
        setBody(typed);
        setError(res.error);
        void hapticError();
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
      setError(err instanceof Error && err.message ? err.message : failedText);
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
  return { pending: shown, submit, retry, replyTo, setReplyTo };
}
