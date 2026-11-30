/**
 * Hearts the parent tapped while a saved-list read was in flight.
 * A read that started before a tap must not undo that tap when it returns.
 * No imports, so node tests can load it directly.
 */
export type ShortlistEdits = {
  /** Call before a saved-list read starts. Pass the value to `apply` when it returns. */
  begin(): number;
  mark(id: string, saved: boolean): void;
  /** The read's ids plus every tap made after `since`. */
  apply(ids: readonly string[], since: number): string[];
  clear(): void;
};

export function createShortlistEdits(): ShortlistEdits {
  let seq = 0;
  const edits = new Map<string, { saved: boolean; seq: number }>();
  return {
    begin() {
      return seq;
    },
    mark(id, saved) {
      seq += 1;
      edits.set(id, { saved, seq });
    },
    apply(ids, since) {
      const out = new Set(ids);
      for (const [id, edit] of edits) {
        if (edit.seq <= since) continue;
        if (edit.saved) out.add(id);
        else out.delete(id);
      }
      return [...out];
    },
    clear() {
      edits.clear();
    },
  };
}
