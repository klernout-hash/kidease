/** Pages and the in-page black-box check for scripts/dark-mode-audit.mjs. */

import { DARK_MODE_READY, supportsSystemAppearance } from "../src/lib/theme.ts";

export function expectedAuditTheme(path, theme) {
  const pathname = new URL(path, "http://localhost").pathname;
  return DARK_MODE_READY || supportsSystemAppearance(pathname) ? theme : "light";
}

export const DARK_AUDIT_WIDTHS = [375, 430];

/** Six desks. Each signed-in desk includes its Me / Menu screen. */
export const DARK_AUDIT_DESKS = [
  { id: "guest", role: null, paths: ["/", "/menu", "/search?q=Winnipeg"] },
  { id: "parent", role: "parent", paths: ["/", "/parent?tab=saved", "/inbox?view=family", "/menu"] },
  { id: "daycare", role: "provider", paths: ["/provider?desk=today", "/provider?desk=listings", "/inbox?view=centre", "/menu"] },
  { id: "staff", role: "staff", paths: ["/provider?desk=today", "/menu"] },
  { id: "admin", role: "admin", paths: ["/admin?tab=queue", "/menu"] },
  { id: "government", role: "government", paths: ["/gov", "/menu"] },
];

/** sRGB relative luminance of "rgb(a)" text, or null when transparent. */
export function luminance(color) {
  const m = /rgba?\(([^)]+)\)/.exec(String(color || ""));
  if (!m) return null;
  const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  const [r, g, b] = parts;
  const a = parts.length > 3 ? parts[3] : 1;
  if (!(a > 0.5)) return null;
  const lin = (v) => {
    const c = v / 255;
    return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}

/** True for #000 and #101218 (and anything within a few steps of them). */
export function nearBlack(color) {
  const m = /rgba?\(([^)]+)\)/.exec(String(color || ""));
  if (!m) return false;
  const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
  const [r, g, b] = parts;
  const a = parts.length > 3 ? parts[3] : 1;
  if (!(a > 0.5)) return false;
  return (r <= 6 && g <= 6 && b <= 6) || (Math.abs(r - 16) <= 4 && Math.abs(g - 18) <= 4 && Math.abs(b - 24) <= 4);
}

/**
 * Runs in the page. Lists visible boxes (at least 24x24) painted #000 or
 * #101218 whose nearest painted ancestor is light (luminance above 0.5).
 * Self-contained so page.evaluate can serialize it.
 */
export function blackBoxScript() {
  function parse(color) {
    const m = /rgba?\(([^)]+)\)/.exec(String(color || ""));
    if (!m) return null;
    const p = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    return { r: p[0], g: p[1], b: p[2], a: p.length > 3 ? p[3] : 1 };
  }
  function lum(c) {
    const lin = (v) => {
      const x = v / 255;
      return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
    };
    return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
  }
  function black(c) {
    if (!c || !(c.a > 0.5)) return false;
    return (c.r <= 6 && c.g <= 6 && c.b <= 6) || (Math.abs(c.r - 16) <= 4 && Math.abs(c.g - 18) <= 4 && Math.abs(c.b - 24) <= 4);
  }
  function backdrop(el) {
    for (let node = el.parentElement; node; node = node.parentElement) {
      const c = parse(getComputedStyle(node).backgroundColor);
      if (c && c.a > 0.5) return c;
    }
    const body = parse(getComputedStyle(document.body).backgroundColor);
    return body && body.a > 0.5 ? body : { r: 255, g: 255, b: 255, a: 1 };
  }
  function name(el) {
    const ke = el.getAttribute("data-ke");
    const cls = typeof el.className === "string" ? el.className.split(/\s+/).slice(0, 3).join(".") : "";
    return `${el.tagName.toLowerCase()}${ke ? `[data-ke="${ke}"]` : ""}${cls ? `.${cls}` : ""}`;
  }
  const found = [];
  for (const el of document.querySelectorAll("body *")) {
    const style = getComputedStyle(el);
    if (style.visibility === "hidden" || style.display === "none" || Number(style.opacity) < 0.1) continue;
    const rect = el.getBoundingClientRect();
    if (rect.width < 24 || rect.height < 24) continue;
    if (rect.bottom < 0 || rect.right < 0 || rect.left > innerWidth) continue;
    const bg = parse(style.backgroundColor);
    if (!black(bg)) continue;
    const under = backdrop(el);
    if (lum(under) > 0.5) found.push(`${name(el)} ${Math.round(rect.width)}x${Math.round(rect.height)} on rgb(${under.r},${under.g},${under.b})`);
  }
  return found;
}
