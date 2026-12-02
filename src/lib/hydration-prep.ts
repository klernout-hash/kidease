/**
 * Capacitor on an older Android WebView (no document-start script support, for
 * example WebView 91 on Android 12) writes its native bridge into the page's
 * HTML: `<head>` + newline + `<script type="text/javascript">…</script>` + newline.
 * Newer WebViews run the bridge as a document-start script and add nothing.
 *
 * React hydrates the whole document. Inside `<head>` it walks the existing
 * nodes, and a text node is a node it must match: the stray newline at the top
 * of `<head>` met React's first head element, nothing matched, and every page
 * of every desk threw React error #418 and re-rendered on the client.
 *
 * KidEase never renders text straight into `<head>`, so whitespace-only text
 * nodes there are always foreign; they are removed, with the bridge script
 * itself (it has already run). Our own head scripts never carry a `type`
 * attribute, and structured data uses `application/ld+json`.
 */
type HeadLike = {
  childNodes: ArrayLike<{ nodeType: number; nodeValue: string | null; parentNode: { removeChild(node: unknown): unknown } | null }>;
  querySelectorAll(selector: string): ArrayLike<{ parentNode: { removeChild(node: unknown): unknown } | null }>;
};

export function dropInjectedHeadNodes(doc: { head: HeadLike | null | undefined }): number {
  const head = doc.head;
  if (!head) return 0;
  let dropped = 0;
  for (const node of Array.from(head.querySelectorAll('script[type="text/javascript"]:not([src])'))) {
    node.parentNode?.removeChild(node);
    dropped += 1;
  }
  for (const node of Array.from(head.childNodes)) {
    // 3 = TEXT_NODE. Only whitespace: real text is never ours to delete.
    if (node.nodeType === 3 && !/\S/.test(node.nodeValue || "")) {
      node.parentNode?.removeChild(node);
      dropped += 1;
    }
  }
  return dropped;
}
