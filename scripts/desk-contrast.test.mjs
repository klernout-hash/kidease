/**
 * Desk status pills and the account avatar (axe six-desk scan, Dec 2026).
 * Every `bg-[#…] text-[#…]` pill in components and routes meets 4.5:1, and the
 * header avatar link takes its name from its text, not an aria-label that
 * differs from the visible initials (label-content-name-mismatch).
 */
import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";

const root = new URL("..", import.meta.url).pathname;

function files(dir) {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    return statSync(path).isDirectory() ? files(path) : /\.tsx$/.test(name) ? [path] : [];
  });
}

function luminance(hex) {
  const c = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255);
  const [r, g, b] = c.map((x) => (x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a, b) {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
}

test("contrast helper matches WCAG reference values", () => {
  assert.equal(Math.round(contrast("FFFFFF", "000000")), 21);
  assert.ok(contrast("D98A00", "FFF3D6") < 4.5);
  assert.ok(contrast("945A00", "FFF3D6") >= 4.5);
});

test("every bg/text pill pair in components and routes is at least 4.5:1", () => {
  const pair = /bg-\[#([0-9a-f]{6})\]\s+text-\[#([0-9a-f]{6})\]|text-\[#([0-9a-f]{6})\]\s+bg-\[#([0-9a-f]{6})\]/gi;
  const low = [];
  for (const file of [...files(join(root, "src/components")), ...files(join(root, "src/routes"))]) {
    for (const m of readFileSync(file, "utf8").matchAll(pair)) {
      const [bg, fg] = m[1] ? [m[1], m[2]] : [m[4], m[3]];
      const ratio = contrast(fg, bg);
      if (ratio < 4.5) low.push(`${file.replace(root, "")}: #${fg} on #${bg} = ${ratio.toFixed(2)}`);
    }
  }
  assert.deepEqual(low, []);
});

test("the header avatar link is named by its text; the initials are decoration", () => {
  const src = readFileSync(join(root, "src/components/header-account.tsx"), "utf8");
  const link = src.slice(src.indexOf('data-ke="header-avatar"'), src.indexOf("</Link>", src.indexOf('data-ke="header-avatar"')));
  assert.doesNotMatch(link, /aria-label=/);
  assert.match(link, /<span className="sr-only">\{t\("menuAccountSettings"\)\}<\/span>/);
  assert.match(link, /<span aria-hidden="true"[^>]*>\s*<ProfileAvatar/);
});
