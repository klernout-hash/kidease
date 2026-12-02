/**
 * True while an admin "view as" frame is active on this server request.
 * Reads the same globalThis hook as `view-as-public.ts`, without its imports,
 * so data modules can check it cheaply. A browser bundle has no hook: false.
 */
type ViewAsReadHook = { __kideaseReadViewAs__?: () => unknown };

export function viewAsActive(): boolean {
  try {
    return (globalThis as ViewAsReadHook).__kideaseReadViewAs__?.() != null;
  } catch {
    return false;
  }
}
