export type DeskWorkOption = { id: string; label: string; href: string };

type DeskWorkState = { label: string; options: DeskWorkOption[] };

let state: DeskWorkState = { label: "", options: [] };
const listeners = new Set<() => void>();

export function deskWorkSnapshot(): DeskWorkState {
  return state;
}

export function setDeskWork(next: DeskWorkState) {
  state = next;
  listeners.forEach((listener) => listener());
}

export function subscribeDeskWork(listener: () => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function publishDeskSearch(value: string) {
  try {
    sessionStorage.setItem("ke-desk-search", value);
  } catch {
    /* private mode */
  }
  window.dispatchEvent(new CustomEvent("kidease-desk-search", { detail: value }));
}
