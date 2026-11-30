import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { runInNewContext } from "node:vm";
import { isDeskShellPath } from "../src/lib/desk-shell-path.ts";
import { decideVisitorLocale, localeRedirectTarget } from "../src/lib/locale-geo.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");
const document = { method: "GET", accept: "text/html", secFetchDest: "document" };

test("the header Menu button opens the existing /menu page", () => {
  const button = read("src/components/desk-menu-button.tsx");
  assert.match(button, /data-ke="desk-menu-button"/);
  assert.match(button, /to=\{menuDeskPath\(pathname\)\}/);
  assert.match(button, /aria-label=\{t\("menu"\)\}/);
  assert.match(button, /min-h-11 min-w-11/);
  // It is a link into the Menu page, not a drawer or a second menu style.
  assert.doesNotMatch(button, /setOpen|nav-drawer|aria-controls/);
});

test("every desk header carries the Menu button, top right, at every width", () => {
  const header = read("src/components/desk-header.tsx");
  // Last control in the right-hand group: after Sign in or the account photo.
  assert.match(header, /<HeaderAccount \/>[\s\S]*?\)\}\s*<DeskMenuButton \/>\s*<\/div>/);
  assert.doesNotMatch(header, /hidden[^"]*"[^>]*DeskMenuButton/);
  const shell = read("src/components/shell.tsx");
  // Desk shell (guest, parent, staff, daycare, admin, government): the header chrome is always rendered.
  assert.match(shell, /<DeskWorkHeader \/>\s*<div data-ke="desk-guest-header">\s*<DeskHeaderChrome/);
  // /menu and /verify-2fa headers use the same chrome.
  assert.equal((shell.match(/<DeskHeaderChrome /g) || []).length, 3);
  assert.match(read("src/components/shell-lite.tsx"), /<DeskHeaderChrome /);
  assert.match(read("src/components/gov/gov-frame.tsx"), /<Shell>/);
  // Work desks keep the Menu button visible next to the account photo, and reserve its width.
  const css = read("src/styles.css");
  assert.match(css, /\[data-ke="desk-guest-header"\] a\[data-ke="desk-menu-button"\]\[href\] \{\s*display: grid !important;\s*pointer-events: auto !important;/);
  assert.match(css, /\[data-ke="desk-work-header"\] \{\s*padding-right: calc\(.* \+ 48px \+ 0\.5rem \+ 44px \+ 0\.5rem\) !important;/);
  for (const path of ["/", "/fr", "/parent", "/provider", "/menu", "/admin", "/gov", "/fr/gov/centres", "/search", "/inbox"]) {
    assert.equal(isDeskShellPath(path), true, path);
  }
});

test("the Menu page and the five-tab bar are not restyled by the Menu button", () => {
  const tab = read("src/components/app-tab-bar.tsx");
  assert.doesNotMatch(tab, /desk-menu-button|DeskMenuButton/);
  assert.doesNotMatch(read("src/components/app-menu-screen.tsx"), /desk-menu-button|DeskMenuButton/);
});

test("English is the default unless the visitor chose French", () => {
  for (const input of [
    {},
    { country: "CA", region: "MB" },
    { country: "CA", region: "QC" },
    { country: "CA", region: "NB", acceptLanguage: "fr-CA,fr;q=0.9" },
    { preferredLocale: "fr" },
  ]) {
    assert.equal(localeRedirectTarget({ ...document, pathname: "/", ...input }), null, JSON.stringify(input));
  }
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", cookie: "fr" }), "/fr");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", profileChosen: true, profileLocale: "fr" }), "/fr");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/fr", cookie: "fr" }), null);
  assert.equal(decideVisitorLocale({ cookie: "fr" }).explicit, true);
  const server = read("src/lib/locale-choice.server.ts");
  assert.match(server, /if \(!decision\.explicit && decision\.locale === "fr"\) \{\s*return \{ \.\.\.decision, locale: "en", source: "default", redirectTo \};/);
  assert.doesNotMatch(read("src/components/fr-ca-boot.tsx"), /location\.replace|navigator\.language/);
});

test("System appearance stays light on a desk; an explicit Dark choice still works", () => {
  const boot = read("public/theme-boot.js");
  for (const [stored, osDark, desk, resolved] of [
    ["system", true, "1", "light"],
    ["system", false, "1", "light"],
    ["dark", false, "1", "dark"],
    ["light", true, "1", "light"],
    ["system", true, "0", "dark"],
    [null, true, "1", "light"],
  ]) {
    const rootEl = { dataset: { desk }, style: {} };
    runInNewContext(boot, {
      window: { matchMedia: () => ({ matches: osDark }), localStorage: { getItem: () => stored } },
      document: { documentElement: rootEl },
    });
    assert.equal(rootEl.dataset.resolvedTheme, resolved, `stored=${stored} osDark=${osDark} desk=${desk}`);
  }
  assert.match(read("src/lib/theme.ts"), /export function resolveThemeFor\(preference: ThemePreference, onDesk: boolean/);
});

test("desktop home bugs stay fixed", () => {
  const css = read("src/styles.css");
  // Open now keeps its white label on the dark pill at every width.
  assert.match(css, /\[data-ke="age-tile-open"\] span,[\s\S]{0,80}color: #fff !important;/);
  // One Continue where you left off.
  assert.match(css, /\[data-ke="home-hero-pills"\]:has\(\[data-ke="resume-visit"\]\) \[data-ke="desk-continue"\]/);
  // No band behind the hero search.
  assert.match(css, /html\[data-look="clean"\]\[data-desk="1"\] \[data-ke="home-search-hero"\] \{\s*background: transparent !important;/);
  // Claim strip text uses fixed navy, not the theme foreground.
  const strip = read("src/components/hero-claim-strip.tsx");
  assert.match(strip, /data-ke="home-claim-link"/);
  const hero = strip.slice(strip.indexOf("home-claim-link"), strip.indexOf("{lower ? ("));
  assert.ok(hero.length > 100);
  assert.doesNotMatch(hero, /text-fg/);
  // No English "in" inside the French heading.
  const spots = read("src/components/desk-open-spots.tsx");
  assert.doesNotMatch(spots, /\} in \$\{/);
  assert.match(spots, /deskSpotsOpenIn/);
  for (const pack of ["copy-en.ts", "copy-fr.ts"]) {
    for (const key of ["deskSpotsOpenIn", "deskSpotsLicensedIn", "deskSpotsLicensed", "deskSpotsLicensedNear"]) {
      assert.match(read(`src/lib/${pack}`), new RegExp(`${key}: "`), `${pack} ${key}`);
    }
  }
  assert.match(read("src/lib/copy-fr.ts"), /deskSpotsOpenIn: "Places ouvertes à \{city\}"/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const json = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    for (const key of ["deskSpotsOpenIn", "deskSpotsLicensedIn", "deskSpotsLicensed", "deskSpotsLicensedNear"]) {
      assert.equal(typeof json[key], "string", `${lang} ${key}`);
    }
    assert.match(json.deskSpotsOpenIn, /\{city\}/);
  }
});

test("daycare Today keeps its links, verbs, and real counts", () => {
  const today = read("src/components/host-style-today.tsx");
  assert.match(today, /data-ke="today-see-day"/);
  assert.match(today, /data-ke="today-staff-rota"/);
  assert.match(today, /"Upload"/);
  assert.match(today, /"Reply"/);
  assert.match(today, /"Review"/);
  assert.match(today, /data-ke="today-check-in"[\s\S]{0,120}<Check /);
  // The email-code nudge is its own slim row, not a row inside Up next.
  assert.match(today, /data-ke="today-attention"/);
  assert.doesNotMatch(today, /<ul className="text-sm">\s*\{attention/);
  // Never invent a ratio problem: only a saved in-ratio flag shows a status.
  assert.doesNotMatch(today, /Over ratio/);
});

test("parent desk: approved top, plain day label, calm attention, one message row, upcoming tours", async () => {
  const desk = read("src/components/parent-desk.tsx");
  assert.match(desk, /explore=\{\s*<div data-ke="parent-home-explore"[\s\S]*?<MobileSearchHome[\s\S]*?<SmartMatchEntry card \/>[\s\S]*?<ExploreAgeTiles audience="parent" \/>/);
  const home = read("src/components/parent-home.tsx");
  assert.match(home, /data-ke="parent-next-tour-card"/);
  assert.match(home, /\{stage !== "pending" && !loadError && !explore \? \(/);
  const care = read("src/components/parent-home-care.tsx");
  assert.doesNotMatch(care, /\{attendance\.localDay\}<\/time>|No saved note for this day/);
  assert.match(care, /"No notes yet today\."/);
  const { careDayLabel } = await import("../src/components/parent-home-care.tsx").catch(() => ({}));
  if (careDayLabel) {
    const label = careDayLabel("2026-11-30", "America/Winnipeg", false, new Date("2026-11-30T18:00:00Z"));
    assert.match(label, /^Today · Mon, Nov\.? 30 · /);
    assert.doesNotMatch(label, /America\/Winnipeg|2026-11-30/);
  }
  const attention = read("src/components/attention-list.tsx");
  assert.match(attention, /data-ke="attention-all-clear"/);
  assert.match(attention, /attentionAllCaughtUp/);
  const list = read("src/components/inbox-list.tsx");
  assert.match(list, /<SupportDeskBar open=\{supportOpen\} onOpen=\{setSupportOpen\} supportChipOnly \/>\s*<\/div>/);
  assert.match(read("src/routes/inbox.tsx"), /data-ke="inbox-pick-empty"/);
  assert.match(read("src/components/thread-chrome.tsx"), /bg-\[#1E40AF\] text-white/);
  const tours = read("src/components/tour-calendar-page.tsx");
  assert.match(tours, /data-ke="tour-upcoming"/);
  assert.match(tours, /Find a centre to tour/);
  assert.doesNotMatch(tours, /does not email, text, or call|n’envoie pas de courriel, de texto/);
});
