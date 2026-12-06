import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import {
  FOOTER_COLUMNS,
  FOOTER_DAYCARES,
  FOOTER_KIDEASE,
  FOOTER_LEGAL,
  FOOTER_PARENTS,
  FOOTER_SUPPORT,
  footerLinkLabel,
} from "../src/lib/site-footer-nav.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const footer = src("src/components/site-footer.tsx");
const nav = src("src/lib/site-footer-nav.ts");
const css = src("src/styles.css");
const copySrc = src("src/lib/copy-en.ts") + src("src/lib/copy-fr.ts");
function copyValue(key, locale) {
  const block = src(locale === "fr" ? "src/lib/copy-fr.ts" : "src/lib/copy-en.ts");
  const match = block.match(new RegExp(`\\n    ${key}: "([^"]*)"`));
  assert.ok(match, `copy ${locale}.${key}`);
  return match[1];
}

function labels(links, locale) {
  const t = (key) => copyValue(key, locale);
  return links.map((link) => footerLinkLabel(link, t, locale));
}

function destinations(links) {
  return links.map((link) => `${link.to}|${JSON.stringify(link.search ?? {})}|${link.localePaired ? "paired" : "bare"}`);
}

test("footer Get the app stays in KidEase; Rate KidEase is not a footer label", () => {
  assert.ok(FOOTER_KIDEASE.some((link) => link.to === "/get-app" && link.labelKey === "getApp"));
  assert.ok(!FOOTER_PARENTS.some((link) => link.to === "/get-app"));
  assert.ok(!FOOTER_KIDEASE.some((link) => link.labelKey === "rateKidEase"));
  assert.ok(!FOOTER_PARENTS.some((link) => link.labelKey === "rateKidEase"));
  assert.doesNotMatch(nav, /rateKidEase/);
});

test("footer has Parents, Daycares, and one combined Help and KidEase column", () => {
  assert.match(footer, /ke-footer-cols/);
  assert.match(footer, /data-footer-col=\{id\}/);
  assert.match(footer, /id="parents"/);
  assert.match(footer, /id="daycares"/);
  assert.doesNotMatch(footer, /id="kidease"/);
  assert.match(footer, /id="support"/);
  assert.match(footer, /Help & KidEase/);
  assert.match(footer, /Aide et KidEase/);
  assert.equal((footer.match(/<Column\b/g) || []).length, 3);
  assert.match(footer, /\.\.\.FOOTER_COLUMNS\.support, \.\.\.FOOTER_COLUMNS\.kidease/);
  assert.match(footer, /title="Parents"/);
  assert.match(footer, /Garderies/);
  assert.match(footer, /Daycares/);
  assert.doesNotMatch(footer, /aria-label=\{fr \? "Juridique" : "Legal"\}/);
  const privacyLinks = nav.match(/"\/privacy"/g) ?? [];
  assert.equal(privacyLinks.length, 1, "privacy lives in Support only; verify-listings goes to /verify");
  assert.match(nav, /"\/about"/);
  assert.match(nav, /"\/verify"/);
  assert.match(nav, /verifyListings/);
});

test("hamburger is Parents, Daycares, Support; jobs are not a second Caregivers group", () => {
  const footerParents = footer.indexOf('id="parents"');
  const footerDaycares = footer.indexOf('id="daycares"');
  const footerSupport = footer.indexOf('id="support"');
  assert.ok(
    footerParents > 0 &&
      footerDaycares > footerParents &&
      footerSupport > footerDaycares,
  );

  const groups = src("src/lib/app-menu.ts");
  assert.match(groups, /"\/search": "guides"/);
  assert.match(groups, /"\/jobs": "resources"/);
  assert.match(groups, /"\/help": "help"/);
  assert.equal(groups.indexOf('t("footerCaregivers")'), -1);
  assert.match(src("src/lib/site-footer-nav.ts"), /findDaycareJobs/);
  assert.doesNotMatch(groups, /addJobsAtKidEase/);
  assert.doesNotMatch(groups, /postDaycareJob/);
  assert.match(copySrc, /footerCaregivers: "Caregivers & jobs"/);
  assert.match(copySrc, /footerCaregivers: "Éducatrices et emplois"/);
});

test("footer legal bar stays compact and uses FR-CA copy keys", () => {
  assert.match(footer, /ke-footer-inner/);
  assert.match(footer, /t\("footerCopy"\)/);
  assert.match(footer, /t\("neverSell"\)/);
  assert.doesNotMatch(footer, /App Store/);
  assert.doesNotMatch(footer, /Google Play/);
  assert.doesNotMatch(footer, /t\("appStore"\)/);
  assert.doesNotMatch(footer, /t\("googlePlay"\)/);
  assert.doesNotMatch(footer, /t\("operatorSignIn"\)/);
  assert.doesNotMatch(footer, /showOperatorSignIn/);
  assert.doesNotMatch(footer, /<AppStoreStatus/);
  assert.match(footer, /<FooterAppBadges/);
  assert.equal((footer.match(/<ShareKidEaseButton\b/g) || []).length, 1);
  assert.match(copySrc, /comingSoon: "Unavailable right now"/);
  assert.match(copySrc, /comingSoon: "Indisponible pour le moment"/);
  assert.doesNotMatch(copySrc, /operatorSignIn/);
});

test("Support column keeps help and contact; legal links sit on the bottom row", () => {
  const supportTo = FOOTER_SUPPORT.map((link) => link.to);
  const legalTo = FOOTER_LEGAL.map((link) => link.to);
  assert.ok(supportTo.includes("/help"));
  assert.ok(FOOTER_SUPPORT.some((link) => link.to === "/help" && link.localePaired));
  assert.ok(supportTo.includes("/contact"));
  assert.ok(supportTo.includes("/faq"));
  assert.ok(supportTo.includes("/how-it-works"));
  assert.ok(legalTo.includes("/privacy"));
  assert.ok(legalTo.includes("/terms"));
  assert.ok(legalTo.includes("/cookies"));
  assert.ok(!supportTo.includes("/privacy"));
  assert.ok(!supportTo.includes("/delete-account"));
  assert.ok(!supportTo.includes("/unsubscribe"));
  assert.doesNotMatch(nav, /delete-account/);
  assert.doesNotMatch(footer, /SUPPORT_INBOX_EMAIL/);
  assert.doesNotMatch(footer, /mailto:/);
  assert.doesNotMatch(nav, /SUPPORT_INBOX_EMAIL/);
  assert.doesNotMatch(nav, /mailto:/);
  assert.match(copySrc, /contactTitle: "Contact us"/);
  assert.match(copySrc, /contactTitle: "Nous joindre"/);
});

test("KidEase column is company/product; Support does not repeat About, Team, or How It Works", () => {
  const kideaseTo = FOOTER_KIDEASE.map((link) => link.to);
  const supportTo = FOOTER_SUPPORT.map((link) => link.to);
  assert.ok(kideaseTo.includes("/about"));
  assert.ok(kideaseTo.includes("/donate"));
  assert.ok(kideaseTo.includes("/team"));
  assert.ok(kideaseTo.includes("/get-app"));
  assert.ok(!kideaseTo.includes("/how-it-works"));
  assert.ok(!kideaseTo.includes("/start-a-daycare"));
  assert.ok(!kideaseTo.includes("/jobs/post"));
  assert.ok(!supportTo.includes("/about"));
  assert.ok(!supportTo.includes("/team"));
  assert.ok(!supportTo.includes("/verify"));
  assert.ok(!supportTo.includes("/daycare-requirements"));
});

test("Daycares column keeps verify listings and drops About, Team, and Manitoba Child Care", () => {
  const daycareTo = FOOTER_DAYCARES.map((link) => link.to);
  assert.ok(daycareTo.includes("/verify"));
  assert.ok(daycareTo.includes("/daycare-requirements"));
  assert.ok(!daycareTo.includes("/about"));
  assert.ok(!daycareTo.includes("/team"));
  assert.doesNotMatch(nav, /mbChildcare/);
  assert.doesNotMatch(nav, /childcaresearch\.gov\.mb\.ca/);
  assert.doesNotMatch(footer, /mbChildcare/);
});

test("Parents column keeps product links and omits city hubs", () => {
  const parentTo = FOOTER_PARENTS.map((link) => link.to);
  assert.ok(parentTo.includes("/search"));
  assert.ok(parentTo.includes("/cities"));
  assert.ok(!parentTo.includes("/login"));
  assert.ok(parentTo.includes("/benefits"));
  assert.ok(parentTo.includes("/compare"));
  assert.ok(parentTo.includes("/tour-checklist"));
  assert.ok(!parentTo.includes("/get-app"));
  assert.ok(!FOOTER_PARENTS.some((link) => link.labelKey === "parentSignIn"));
  assert.ok(!FOOTER_PARENTS.some((link) => link.labelKey === "saved"));
  assert.ok(FOOTER_KIDEASE.some((link) => link.to === "/get-app" && link.labelKey === "getApp"));
  assert.doesNotMatch(nav, /cityHubs/);
  assert.doesNotMatch(nav, /cityHubPath/);
  assert.doesNotMatch(nav, /daycare\/city/);
  assert.match(nav, /"\/cities"/);
  assert.match(src("src/routes/cities.tsx"), /localePath\(`\/daycare\/city\/\$\{city\.slug\}`, locale\)/);
  assert.match(src("public/sitemap.xml"), /\/daycare\/city\/winnipeg/);
  assert.match(src("public/sitemap.xml"), /https:\/\/www\.kidease\.ca\/cities</);
});

test("Find daycare jobs lives on Daycares only; there is no KidEase careers footer link", () => {
  assert.ok(FOOTER_DAYCARES.some((link) => link.to === "/jobs" && link.labelKey === "findDaycareJobs"));
  assert.ok(!FOOTER_KIDEASE.some((link) => link.to === "/jobs"));
  assert.ok(!FOOTER_KIDEASE.some((link) => link.to === "/jobs/post"));
  assert.ok(!FOOTER_DAYCARES.some((link) => link.to === "/jobs/post"));
  assert.ok(!FOOTER_SUPPORT.some((link) => link.to === "/jobs/post"));
  assert.ok(!FOOTER_LEGAL.some((link) => link.to === "/jobs/post"));
  assert.match(copySrc, /addJobsAtKidEase: "Post a job"/);
  assert.match(copySrc, /addJobsAtKidEase: "Publier un emploi"/);
  assert.doesNotMatch(footer + nav, /Open Road/i);
  assert.doesNotMatch(footer + nav, /openroad/i);
});

test("footer uses three compact columns and native disclosures on narrow screens", () => {
  assert.match(css, /\.ke-footer-inner \{[\s\S]*?max-width: 64rem;/);
  assert.match(css, /\.ke-footer-cols \{[^}]*grid-template-columns: 1fr 1\.1fr 1\.6fr;/);
  assert.match(footer, /<details ref=\{sectionRef\} open/);
  assert.match(footer, /<summary className="ke-footer-title ke-footer-toggle/);
  assert.match(css, /\.ke-footer-link \{[^}]*min-height: 3\.15rem;/);
  assert.doesNotMatch(css, /gap: 3rem 4rem/);
});

test("footer has one app row and no fabricated Huawei download destination", () => {
  const badges = src("src/components/footer-app-badges.tsx");
  assert.match(badges, /liveAppStores\(\)/);
  assert.match(badges, /href=\{store\.url!\}/);
  assert.match(badges, /<span className="ke-footer-store-name" data-ke="footer-store-huawei"/);
  assert.match(badges, /huaweiBadgeAlt\(locale\)/);
  assert.match(badges, /<BadgeImage/);
  assert.doesNotMatch(badges, /store\.id === "huawei" \? name/);
  assert.doesNotMatch(badges, /comingSoon|unavailable|appgallery\.huawei\.com|<ShareKidEaseButton/);
  assert.match(badges, /to=\{localePath\("\/get-app", locale\)\}/);
  assert.doesNotMatch(src("src/routes/index.tsx"), /<AppStoreStatus/);
  assert.match(css, /\.ke-footer-store-badge,\s*\.ke-footer-store-name \{[^}]*width: auto;[^}]*height: 3\.15rem;[^}]*border: 1px solid var\(--color-border\);[^}]*border-radius: 0\.5rem;/);
  assert.match(css, /\.ke-footer-store-art img \{[^}]*height: 100%;[^}]*object-fit: contain;/);
});

test("EN footer labels stay in use order", () => {
  assert.deepEqual(labels(FOOTER_PARENTS, "en"), [
    "Search",
    "Browse by city",
    "Open spots by province",
    "Compare",
    "Tour checklist",
    "Child care benefits program",
  ]);
  assert.deepEqual(labels(FOOTER_DAYCARES, "en"), [
    "List your daycare",
    "Plans",
    "How we verify listings",
    "Daycare requirements",
    "Start a daycare",
    "Find daycare jobs",
  ]);
  assert.deepEqual(labels(FOOTER_SUPPORT, "en"), [
    "Help centre",
    "FAQ",
    "How it works",
    "Contact us",
    "Report a safety concern",
  ]);
  assert.deepEqual(labels(FOOTER_KIDEASE, "en"), [
    "About",
    "Badges",
    "Meet the team",
    "Donate to kids",
    "Get the app",
    "Blog",
  ]);
});

test("FR footer labels stay in the same use order", () => {
  assert.deepEqual(labels(FOOTER_PARENTS, "fr"), [
    "Rechercher",
    "Parcourir par ville",
    "Places ouvertes par province",
    "Comparer",
    "Liste pour la visite",
    "Programme d’aide à la garde d’enfants",
  ]);
  assert.deepEqual(labels(FOOTER_DAYCARES, "fr"), [
    "Inscrire votre garderie",
    "Forfaits",
    "Comment nous vérifions les fiches",
    "Exigences pour les garderies",
    "Ouvrir une garderie",
    "Trouver des emplois en garderie",
  ]);
  assert.deepEqual(labels(FOOTER_SUPPORT, "fr"), [
    "Centre d’aide",
    "FAQ",
    "Comment ça fonctionne",
    "Nous joindre",
    "Signaler une préoccupation de sécurité",
  ]);
  assert.deepEqual(labels(FOOTER_KIDEASE, "fr"), [
    "À propos",
    "Badges",
    "L’équipe",
    "Faire un don aux enfants",
    "Télécharger l’appli",
    "Blogue",
  ]);
});

test("footer does not drop destinations when columns are renamed and reordered", () => {
  const all = Object.values(FOOTER_COLUMNS).flatMap(destinations);
  const legal = destinations(FOOTER_LEGAL);
  for (const dest of [
    "/search|{}|bare",
    "/benefits|{}|bare",
    "/compare|{}|bare",
    "/tour-checklist|{}|bare",
    "/get-app|{}|bare",
    "/claim|{}|bare",
    "/plans|{}|bare",
    "/verify|{}|bare",
    "/daycare-requirements|{}|bare",
    "/jobs|{}|paired",
    "/help|{}|paired",
    "/faq|{}|bare",
    "/contact|{}|paired",
    "/how-it-works|{}|paired",
    "/about|{}|paired",
    "/team|{}|bare",
    "/start-a-daycare|{}|paired",
    "/donate|{}|paired",
    "/blog|{}|paired",
  ]) {
    assert.ok(all.includes(dest), `missing ${dest}`);
  }
  for (const dest of ["/privacy|{}|paired", "/terms|{}|paired", "/cookies|{}|paired"]) {
    assert.ok(legal.includes(dest), `missing legal ${dest}`);
  }
  assert.ok(!all.includes("/jobs/post|{}|paired"));
  assert.ok(!all.includes("/unsubscribe|{}|bare"));
  assert.equal(FOOTER_PARENTS.filter((link) => link.to === "/get-app").length, 0);
  assert.equal(FOOTER_KIDEASE.filter((link) => link.to === "/get-app").length, 1);
});

test("the public shell mounts the site footer once", () => {
  const shell = src("src/components/shell.tsx");
  const css = src("src/styles.css");
  assert.equal((shell.match(/<SiteFooter/g) ?? []).length, 1);
  assert.match(shell, /hideFooter \? null : <SiteFooter \/>/);
  assert.doesNotMatch(shell, /bare \? null/);
  assert.doesNotMatch(src("src/components/site-footer.tsx"), /ke-web-only/);
  assert.doesNotMatch(src("src/components/site-footer.tsx"), /querySelectorAll\("footer\.ke-site-footer"\)/);
  assert.doesNotMatch(css, /footer\.ke-site-footer\.ke-web-only/);
  assert.doesNotMatch(src("src/routes/index.tsx"), /<SiteFooter/);
  assert.doesNotMatch(src("src/components/legal-doc.tsx"), /<SiteFooter/);

  function walk(dir) {
    const out = [];
    for (const entry of readdirSync(dir, { withFileTypes: true })) {
      const full = join(dir, entry.name);
      if (entry.isDirectory()) out.push(...walk(full));
      else if (entry.name.endsWith(".tsx")) out.push(full);
    }
    return out;
  }
  const routes = walk(join(root, "src/routes"));
  for (const file of routes) {
    assert.doesNotMatch(readFileSync(file, "utf8"), /<SiteFooter/, `${file} must not mount a second footer`);
  }
  for (const rel of [
    "src/routes/guides.tsx",
    "src/routes/guides.$code.tsx",
    "src/routes/need-care-fast.tsx",
    "src/routes/daycare.$city.$age.tsx",
    "src/routes/claim.tsx",
    "src/routes/compare.tsx",
    "src/routes/search.tsx",
    "src/routes/about.tsx",
    "src/routes/plans.tsx",
  ]) {
    assert.match(src(rel), /<Shell\b/);
    assert.doesNotMatch(src(rel), /<Shell bare>/);
  }
});

test("unsubscribe stays off the footer and remains on Privacy and account prefs", () => {
  assert.ok(!FOOTER_SUPPORT.some((link) => link.to === "/unsubscribe"));
  assert.match(src("src/lib/legal-copy.ts"), /to: "\/unsubscribe"/);
  assert.match(src("src/routes/account.tsx"), /to="\/unsubscribe"/);
  assert.match(src("src/lib/server/search-alerts.ts"), /Unsubscribe/);
});

test("the Google Play badge in the footer is the same size as the badges beside it", async () => {
  const { readFileSync, readdirSync } = await import("node:fs");
  const css = readFileSync(new URL("../src/styles.css", import.meta.url), "utf8");
  assert.match(css, /\[data-ke="footer-store-play"\] \.ke-footer-store-art \{\s*position: relative;\s*overflow: hidden;\s*aspect-ratio: 646 \/ 192;/);
  assert.match(css, /:has\(img\[src\$="play-en\.png"\], img\[src\$="play-ar\.png"\]\) \{\s*aspect-ratio: 564 \/ 168;/);
  // The numbers above come from the badge files: read each PNG's size from its header so a
  // replaced file with another canvas is noticed here.
  const dir = new URL("../public/store/badges/", import.meta.url);
  for (const name of readdirSync(dir).filter((file) => /^play-.*\.png$/.test(file))) {
    const bytes = readFileSync(new URL(name, dir));
    assert.equal(bytes.readUInt32BE(16), 646, `${name} width`);
    assert.equal(bytes.readUInt32BE(20), 250, `${name} height`);
  }
});
