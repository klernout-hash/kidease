import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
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
  // On the website (laptop) the account pill takes its place (Kyle, 4 Dec 2026): it is
  // the same top-right link to /menu and opens the account list on a plain click.
  assert.match(header, /<HeaderAccount \/>[\s\S]*?\)\}\s*\{website \? null : parentPill \? <DeskMenuPill \/> : <DeskMenuButton \/>\}\s*<\/div>/);
  const pill = read("src/components/account-menu-pill.tsx");
  assert.match(pill, /data-ke="desk-menu-button"/);
  assert.match(pill, /href=\{menu\}/);
  assert.match(pill, /h-12 min-h-11/);
  assert.doesNotMatch(header, /hidden[^"]*"[^>]*DeskMenuButton/);
  const shell = read("src/components/shell.tsx");
  // Desk shell (guest, parent, staff, daycare, admin, government): the header chrome is always rendered.
  // The logo row comes first so it is the website header's top line (Kyle, 4 Dec 2026).
  assert.match(shell, /<div data-ke="desk-guest-header"[^>]*>\s*<DeskHeaderChrome[^>]*\/>\s*<\/div>\s*\{deskToolsBelowHeader \? null : <DeskWorkHeader \/>\}/);
  // /menu and /verify-2fa headers use the same chrome, and so do public pages on the website.
  assert.equal((shell.match(/<DeskHeaderChrome /g) || []).length, 4);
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

test("English is the default, French is automatic only in Québec, and a saved choice wins", () => {
  for (const input of [
    {},
    { country: "CA", region: "MB" },
    { country: "CA", region: "NB", acceptLanguage: "fr-CA,fr;q=0.9" },
    { preferredLocale: "fr" },
  ]) {
    assert.equal(localeRedirectTarget({ ...document, pathname: "/", ...input }), null, JSON.stringify(input));
  }
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", country: "CA", region: "QC" }), "/fr");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", cookie: "en", country: "CA", region: "QC" }), null);
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", cookie: "fr" }), "/fr");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", profileChosen: true, profileLocale: "fr" }), "/fr");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/fr", cookie: "fr" }), null);
  assert.equal(decideVisitorLocale({ cookie: "fr" }).explicit, true);
  const server = read("src/lib/locale-choice.server.ts");
  assert.match(server, /if \(!decision\.explicit && decision\.locale === "fr" && !visitorInQuebec\(shared\)\) \{\s*return \{ \.\.\.decision, locale: "en", source: "default", redirectTo \};/);
  assert.doesNotMatch(read("src/components/fr-ca-boot.tsx"), /location\.replace|navigator\.language/);
});

test("desk dark theme: the fade background, dark tokens on both paths, live switch", () => {
  const css = read("src/styles.css");
  const kit = read("src/desk-kit.css");
  const fade = /radial-gradient\(68% 52% at 100% 0%, color-mix\(in oklab, var\(--color-primary\) 48%, transparent\), transparent 68%\),\s*radial-gradient\(48% 40% at 0% 100%, color-mix\(in oklab, #31456f 80%, transparent\), transparent 72%\),\s*linear-gradient\(180deg, #1a2233 0%, #141820 100%\)/;
  const resolved = css.slice(css.indexOf('html[data-desk="1"][data-resolved-theme="dark"] {'));
  assert.match(resolved, fade);
  const media = css.slice(css.indexOf('html[data-desk="1"]:not([data-theme="light"]):not([data-resolved-theme="light"]) {'));
  assert.match(media, fade);
  // Same token names on both paths, so System and Dark paint the same page.
  const tokens = (block) => [...block.slice(0, block.indexOf("color-scheme: dark")).matchAll(/(--desk-[a-z0-9-]+):/g)].map((m) => m[1]).join(",");
  assert.equal(tokens(resolved), tokens(media));
  // The page, header, cards, chips, and tab bar read the tokens.
  assert.match(kit, /\[data-ke="shell-frame"\] \{\s*background: var\(--desk-page, var\(--desk-bg\)\);\s*background-attachment: fixed;/);
  assert.match(kit, /header\.ke-site-header \{\s*background: var\(--desk-header-bg, var\(--desk-bg\)\);/);
  assert.match(kit, /background: var\(--desk-tab-bg, rgba\(255, 255, 255, 0\.86\)\);/);
  assert.match(kit, /color: var\(--desk-brand, #1a3790\);/);
  assert.doesNotMatch(kit, /\.switcher,[\s\S]{0,120}background: #fff;/);
  // Appearance is not forced light: System still follows the OS, and switching restyles live.
  assert.match(read("public/theme-boot.js"), /pref === "system" && !!window\.matchMedia/);
  assert.match(read("src/components/theme-boot.tsx"), /subscribeSystemTheme/);
});

test("shell, home, and search components pair every white surface with a dark one", () => {
  const files = [
    "src/components/shell.tsx",
    "src/components/shell-lite.tsx",
    "src/components/desk-header.tsx",
    "src/components/desk-work-header.tsx",
    "src/components/desk-menu-button.tsx",
    "src/components/header-account.tsx",
    "src/components/notification-bell.tsx",
    "src/components/app-tab-bar.tsx",
    "src/components/mobile-search-sheet.tsx",
    "src/components/explore-age-tiles.tsx",
    "src/components/hero-claim-strip.tsx",
    "src/components/desk-open-spots.tsx",
    "src/components/desk-spot-map.tsx",
    "src/routes/index.tsx",
    "src/routes/search.tsx",
  ];
  for (const file of files) {
    const text = read(file);
    for (const match of text.matchAll(/"[^"\n]*"|`[^`\n]*`/g)) {
      const value = match[0];
      if (!/(?<![\w:-])(bg-white|bg-\[#fff\]|bg-\[#FFF\])(?![\w/-])/.test(value)) continue;
      assert.match(value, /dark:bg-/, `${file}: ${value.slice(0, 80)}`);
    }
  }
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
  assert.match(read("src/styles.css"), /ke-thread-bubble\[data-own="true"\].*#0d1433/);
  const tours = read("src/components/tour-calendar-page.tsx");
  assert.match(tours, /data-ke="tour-upcoming"/);
  assert.match(tours, /Find a centre to tour/);
  assert.doesNotMatch(tours, /does not email, text, or call|n’envoie pas de courriel, de texto/);
});

test("daycare desk: one open-spots source, overdue rows, employees vs screening", async () => {
  const lib = await import("../src/lib/host-style-today.ts");
  const today = "2026-11-30";
  assert.equal(lib.upNextLeadState({ message: "QA TEST - Monday Nov 9 at 10am", createdAt: "2026-11-08T15:00:00Z" }, today), "overdue");
  assert.equal(lib.upNextLeadState({ message: "Hello", createdAt: "2026-11-30T15:00:00Z" }, today), "next");
  assert.equal(lib.upNextLeadState({ message: "10:00|Tour · Patel family", createdAt: "2026-11-01T15:00:00Z" }, today), "next");
  assert.equal(lib.confirmedOpenSpots({ availabilityKnown: true, spotsInfant: 1, spotsToddler: 2, spotsPreschool: 1 }), 4);
  assert.equal(lib.confirmedOpenSpots({ availabilityKnown: false, spotsInfant: 12 }), null);
  assert.equal(lib.openSpotsConfirmed({ availabilityKnown: false, spotsToddler: 12 }), false);
  // Several centres on screen: the tile adds up the ones that confirmed, and only those.
  assert.equal(lib.confirmedOpenSpotsTotal([{ availabilityKnown: false, spotsInfant: 9 }, { availabilityKnown: true, spotsInfant: 1, spotsToddler: 3 }]), 4);
  assert.equal(lib.confirmedOpenSpotsTotal([{ availabilityKnown: false, spotsInfant: 9 }, null]), null);
  assert.equal(lib.confirmedOpenSpotsTotal([]), null);
  const today_ = read("src/components/host-style-today.tsx");
  assert.match(today_, /confirmedOpenSpots\(focusListing\)/);
  assert.match(today_, /confirmedOpenSpotsTotal\(listings\)/);
  assert.match(today_, /upNextLeadState\(lead, day\) === "overdue"/);
  assert.match(read("src/components/host-listing-desk.tsx"), /on: openSpotsConfirmed\(row\)/);
  const provider = read("src/routes/provider.tsx");
  const employees = provider.slice(provider.indexOf('{desk === "employees" && !staffDesk ? ('), provider.indexOf('{desk === "staff" ? <StaffSchedulingDesk'));
  assert.doesNotMatch(employees, /BackgroundCheckDesk/);
  assert.match(employees, /CentreEmployeesPanel/);
  const screening = provider.slice(provider.indexOf('{desk === "screening" ? ('));
  assert.match(screening.slice(0, 300), /<BackgroundCheckDesk \/>/);
  // The header names the centre on screen.
  assert.match(provider, /const focused = search\.centre \? listings\.find\(\(row\) => row\.id === search\.centre\) : undefined;/);
});

test("staff Today welcomes by first name with a Staff badge; the owner Today does not", () => {
  const provider = read("src/routes/provider.tsx");
  const staff = provider.slice(provider.indexOf('{desk === "today" && deskListings.length > 0 && staffDesk ? ('));
  const staffBlock = staff.slice(0, staff.indexOf("<ChildCheckinDesk />"));
  assert.match(staffBlock, /data-ke="staff-welcome"/);
  assert.match(staffBlock, /t\("staffWelcomeName"\)\.replace\("\{name\}", staffFirstName\(user\?\.displayName\)\)/);
  assert.match(staffBlock, /: t\("staffWelcome"\)/);
  assert.match(staffBlock, /data-ke="staff-badge"/);
  assert.doesNotMatch(read("src/components/host-style-today.tsx"), /staff-badge|staffWelcome/);
  assert.match(read("src/components/header-account.tsx"), /session\?\.centreRole === "staff" \? \([\s\S]*?data-ke="header-staff-badge"/);
  assert.match(read("src/components/phase5-desk.tsx"), /role === "staff" \|\| !slug\) return null/);
  for (const lang of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const json = JSON.parse(read(`src/lib/i18n/${lang}.json`));
    for (const key of ["staffWelcome", "staffWelcomeName", "staffBadge", "attentionAllCaughtUp", "menuEarningsNoneThisMonth"]) {
      assert.equal(typeof json[key], "string", `${lang} ${key}`);
    }
  }
  assert.match(read("src/lib/copy-fr.ts"), /staffWelcomeName: "Bienvenue, \{name\}"/);
  // Admin queue rows all open the review; no one-tap Approve on the overview.
  const admin = read("src/components/admin-desk-page.tsx");
  assert.doesNotMatch(admin, /index === 0 && filter === "all" \? "Approve"/);
  assert.match(admin, /data-ke="admin-queue-age"/);
});

test("every role gets its own Menu: government, admin and staff never see parent rows", () => {
  const menu = read("src/components/app-menu-screen.tsx");
  assert.match(menu, /const govMenu = chrome\.role === "government";/);
  assert.match(menu, /const parentMenu = highlight === "find" && !govMenu && !adminMenu && !staffMenu;/);
  // Parent rows and the Find daycare banner are gated on the parent menu only.
  assert.match(menu, /\) : !parentMenu \? null : \(\s*<Link\s*to=\{localePath\("\/search", locale\)\}\s*data-ke="menu-highlight"/);
  for (const marker of ["children", "documents", "tour-calendar", "family", "centre-tools", "alerts"]) {
    const at = menu.indexOf(`marker="${marker}"`);
    assert.ok(at > 0, marker);
    const before = menu.slice(Math.max(0, at - 1600), at);
    assert.match(before, /parentMenu \? \(/, marker);
  }
  assert.match(menu, /data-ke="menu-gov-rows"[\s\S]*?\/gov\/centres[\s\S]*?\/gov\/inspection-sync[\s\S]*?\/gov\/reports/);
  assert.match(menu, /data-ke="menu-admin-rows"/);
  assert.match(menu, /data-ke="menu-staff-rows"/);
});

test("admin overview tiles keep label contrast in dark", () => {
  const css = read("src/styles.css");
  assert.match(css, /\[data-resolved-theme="dark"\] \[data-ke="admin-overview-tile"\] \{\s*background: var\(--desk-card\) !important;/);
  assert.match(css, /\[data-resolved-theme="dark"\] \[data-ke="admin-overview-tile"\] p:last-child \{\s*color: var\(--desk-muted\) !important;/);
});

test("the Staff badge never wraps (390px, 320px, FR Personnel)", () => {
  const header = read("src/components/header-account.tsx");
  assert.match(header, /data-ke="header-staff-badge"\s*className="[^"]*whitespace-nowrap[^"]*"/);
  assert.match(header, /data-ke="header-staff-badge"\s*className="[^"]*max-w-none[^"]*"/);
  const provider = read("src/routes/provider.tsx");
  assert.match(provider, /whitespace-nowrap rounded-full bg-\[#DDF4F2\][^"]*" data-ke="staff-badge"/);
  assert.match(provider, /<span className="shrink-0">\{t\("staffBadge"\)\}<\/span>/);
  assert.match(provider, /data-ke="staff-centre" className="min-w-0 truncate"/);
  assert.match(read("src/lib/copy-fr.ts"), /staffBadge: "Personnel"/);
});

test("daycare Today fits a 320–390px phone", () => {
  const today = read("src/components/host-style-today.tsx");
  assert.match(today, /flex flex-wrap gap-x-4 gap-y-2\.5" data-ke="today-room-bars"/);
  assert.match(today, /<span className="min-w-0 truncate">\{room\.label\}<\/span>/);
  assert.match(today, /flex flex-wrap gap-2\.5" data-ke="today-hero-actions"/);
  const css = read("src/styles.css");
  assert.match(css, /@media \(max-width: 420px\) \{\s*html\[data-desk="1"\] \[data-ke="today-hero-actions"\] \.ke-today-hero-btn \{\s*flex: 1 1 100%;/);
  assert.match(css, /\[data-ke="today-tiles"\] > article \{\s*min-width: 0;\s*max-width: 100%;/);
});
