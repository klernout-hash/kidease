/**
 * Capacitor on an older Android WebView (no document-start script support, for
 * example WebView 91 on Android 12) injects its native bridge into the page as
 * `<script type="text/javascript">` at the very top of `<head>`. React hydrates
 * the whole document and matches `<head>` scripts in order, so that one extra
 * leading script shifted every match by one and the last script React renders
 * found no node: React error #418 on every page, then a full client re-render.
 *
 * The injected script has already run by the time the app bundle starts, so its
 * node can go. KidEase's own head scripts never carry a `type` attribute, and
 * structured data uses `application/ld+json`, so nothing of ours matches.
 */
export function dropInjectedHeadScripts(doc: { head: ParentNode | null }): number {
  const head = doc.head;
  if (!head) return 0;
  let dropped = 0;
  for (const node of Array.from(head.querySelectorAll('script[type="text/javascript"]:not([src])'))) {
    node.parentNode?.removeChild(node);
    dropped += 1;
  }
  return dropped;
}
