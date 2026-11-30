import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { isDeskShellPath } from "../src/lib/desk-shell-path.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

test("every desk path stays on the app shell, including a 1920px window", () => {
  const desks = [
    ["/", "guest"],
    ["/fr", "guest"],
    ["/search", "guest"],
    ["/daycare/little-maple", "guest"],
    ["/claim", "guest"],
    ["/help", "guest"],
    ["/login", "guest"],
    ["/parent", "parent"],
    ["/fr/parent", "parent"],
    ["/inbox", "parent"],
    ["/saved", "parent"],
    ["/provider", "daycare"],
    ["/fr/provider", "daycare"],
    ["/provider/leads", "daycare"],
    ["/menu", "staff"],
    ["/admin", "admin"],
    ["/admin-trust", "admin"],
    ["/gov", "government"],
    ["/fr/gov/centres", "government"],
    ["/gov/inspection-sync", "government"],
    ["/gov/reports", "government"],
  ];
  for (const [path] of desks) {
    assert.equal(isDeskShellPath(path), true, path);
  }
});

test("public marketing pages are not desks and can keep the website chrome", () => {
  for (const path of ["/about", "/how-it-works", "/privacy", "/terms", "/blog", "/plans", "/faq"]) {
    assert.equal(isDeskShellPath(path), false, path);
  }
});

test("nothing restores the old desk chrome", () => {
  const boot = read("public/channel-boot.js");
  const css = read("src/styles.css");
  const shell = read("src/components/desk-shell.tsx");
  const frame = read("src/components/gov/gov-frame.tsx");
  const tab = read("src/components/app-tab-bar.tsx");
  const rootHtml = read("src/routes/__root.tsx");
  assert.match(boot, /r\.dataset\.desk = desk \? "1" : "0"/);
  assert.match(boot, /desk \|\| w < 1024/);
  assert.match(read("src/lib/runtime.ts"), /isDeskShellPath\(pathname\)/);
  assert.match(read("src/lib/runtime.ts"), /isDeskShellPath\(input\.pathname\)\) return "app"/);
  assert.match(rootHtml, /channel-boot\.js\?v=11/);
  assert.match(rootHtml, /data-desk=\{deskShell \? "1" : "0"\}/);
  assert.doesNotMatch(css, /ke-home-web\.ke-web-only \{\s*display: block !important/);
  assert.doesNotMatch(css, /min-aspect-ratio:\s*6\/5[\s\S]{0,240}flex-direction:\s*column/);
  assert.doesNotMatch(css, /max-width:\s*720px/);
  assert.doesNotMatch(shell, /data-ke="desk-desktop-nav"/);
  assert.doesNotMatch(frame, /data-ke="gov-menu"/);
  assert.match(frame, /<Shell>/);
  assert.match(tab, /navOverview/);
  assert.match(tab, /navMyRoom/);
  assert.match(tab, /navForDaycares/);
  assert.doesNotMatch(tab, /localStorage/);
  assert.doesNotMatch(tab, /useAirbnbUi/);
  assert.doesNotMatch(read("src/components/shell.tsx"), /old-shell|legacy-nav|data-ui-fallback/);
  const deskHeader = read("src/components/desk-header.tsx");
  assert.doesNotMatch(deskHeader, /LanguageSelect|help-button|header-care-categories|NavDrawer|setOpen/);
  assert.match(deskHeader, /data-ke="menu-trigger"/);
  assert.match(deskHeader, /menuTo/);
  assert.match(read("src/components/shell.tsx"), /menuTo=\{localePath\("\/menu", locale\)\}/);
  assert.doesNotMatch(read("src/components/shell-lite.tsx"), /menuTo=/);
  assert.match(deskHeader, /data-ke="header-login"/);
  assert.match(deskHeader, /data-ke="list-your-daycare"/);
});
