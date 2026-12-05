// The website home, Kyle, 3 Dec 2026:
//  "At the bottom of the site the old website layout is gone (kidease video, create a
//   daycare / parent account / footer menu with all tabs)."
//  "We dont need Explore / saved / messages / profile in the top header of a guest screen
//   on the website. Have it how airbnb has there layout. Also make our search bar frozen
//   when you scroll... Messages should never live in a unsigned in account."
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { isDeskShellPath, isWebsiteFooterPath } from "../src/lib/desk-shell-path.ts";

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");
const css = src("src/styles.css");
const home = src("src/routes/index.tsx");
const bar = src("src/components/app-tab-bar.tsx");
const search = src("src/components/mobile-search-sheet.tsx");
const WEBSITE = '@media (min-width: 1024px) and (hover: hover) and (pointer: fine) {';
const W = 'html[data-desk="1"]:not([data-runtime="ios"]):not([data-runtime="android"])';
const block = (name) => {
  const start = css.indexOf(`/* ${name}:start`);
  const end = css.indexOf(`/* ${name}:end */`);
  assert.ok(start >= 0 && end > start, `${name} block`);
  return css.slice(start, end);
};

test("the website's lower half sits after the rows, once, and shows on the website only", () => {
  const at = home.indexOf('data-ke="home-web-bottom"');
  assert.ok(at > home.indexOf('data-ke="home-rows"'), "after the rows");
  assert.ok(at > home.indexOf('data-ke="home-claim-strip-lower"'), "after the claim strip");
  const lower = home.slice(at, home.indexOf("<RoleEnrollDialog"));
  // Same sections, same order as before 30 Nov: how it works, sign-up, why, quotes, last call.
  const order = ['id="how"', "<HomeHowVideo />", 'id="enroll"', "<RoleEnrollChooser", 'trustWhyTitle', 'quotesTitle', 'finalCtaTitle'].map((needle) => lower.indexOf(needle));
  assert.ok(order.every((n, i) => n >= 0 && (i === 0 || n > order[i - 1])), `order ${order}`);
  // Nothing the page already has comes back twice.
  assert.doesNotMatch(lower, /RecentlyViewedRow|HeroClaimStrip|MobileSearchHome|featuredSearch/);
  for (const once of ['id="how"', 'id="enroll"', "<HomeHowVideo />", "<RoleEnrollChooser"]) assert.equal(home.split(once).length - 1, 1, once);
  const rules = block("ke-website-bottom");
  assert.match(rules, /\n\[data-ke="home-web-bottom"\] \{\s*display: none;\s*\}/);
  assert.ok(rules.includes(`${WEBSITE}\n  ${W} [data-ke="home-web-bottom"] {\n    display: block;`));
  // No rule shows it at a phone or tablet width, or in the store apps.
  const shows = [...css.matchAll(/([^{}]*)\{[^{}]*\}/g)].filter((m) => m[1].includes('[data-ke="home-web-bottom"]') && /display: (block|flex|grid)/.test(m[0]));
  assert.equal(shows.length, 1);
  assert.ok(shows[0][1].includes(':not([data-runtime="ios"]):not([data-runtime="android"])'));
});

test("the footer is back on the public website pages and nowhere else", () => {
  for (const path of ["/", "/fr", "/help", "/fr/help", "/claim", "/fr/claim", "/for-daycares"]) {
    assert.equal(isWebsiteFooterPath(path), true, path);
    assert.equal(isDeskShellPath(path), true, path);
  }
  for (const path of ["/parent", "/provider", "/admin", "/gov", "/support", "/inbox", "/menu", "/account", "/search", "/daycare/sample-centre", "/login", "/signup", "/saved", "/notifications", "/helpful"]) {
    assert.equal(isWebsiteFooterPath(path), false, path);
  }
  assert.match(src("src/components/site-footer.tsx"), /<footer className="ke-site-footer mt-auto" data-web-footer=\{webFooter \? "" : undefined\}>/);
  // The rule sits in the same layer as the website header rules, so it beats the rule that
  // hides the footer in the app; it needs a mouse and never applies in the store apps.
  const nav = css.slice(css.indexOf("ke-website-nav:start"), css.indexOf("/* ke-website-nav:end */"));
  assert.match(nav, /:not\(\[data-runtime="ios"\]\):not\(\[data-runtime="android"\]\):not\(\[data-runtime="native"\]\):not\(\[data-native="1"\]\) \.ke-site-footer\[data-web-footer\] \{\s*display: block !important;/);
  assert.ok(nav.indexOf(".ke-site-footer[data-web-footer]") > nav.indexOf(WEBSITE));
  // The app rule that hides it everywhere else is untouched.
  assert.match(css, /html\[data-channel="app"\] \.ke-site-footer,\s*html\[data-runtime="ios"\] \.ke-site-footer,/);
});

test("the website header has no row of links, except a daycare's four tabs (Kyle, 4 Dec 2026)", () => {
  const nav = css.slice(css.indexOf("ke-website-nav:start"), css.indexOf("/* ke-website-nav:end */"));
  // Every bar without the daycare's mark is hidden, and so is every tab that is not one of its four.
  assert.match(nav, /\[data-ke="app-tab-bar"\]:not\(\[data-website-tabs\]\),[\s\S]*?\[data-ke="app-tab"\]:not\(\[data-header-tab\]\) \{\s*display: none !important;/);
  assert.match(bar, /data-bar=\{storeTabs \? "store" : kind\}/);
  assert.match(bar, /data-website-tabs=\{headerTabs\.length \? "" : undefined\}/);
});

test("Tours and Messages never show before sign-in", () => {
  const guest = bar.slice(bar.indexOf('{kind === "guest" && !storeTabs ? ('), bar.indexOf("export function tabInitials"));
  assert.deepEqual([...guest.matchAll(/marker="([a-z-]+)"/g)].map((m) => m[1]), ["explore", "saved", "profile"]);
  assert.doesNotMatch(guest, /t\("messages"\)|\/inbox|t\("navTours"\)|tab=tours/);
  assert.match(bar, /kind === "guest" && !storeTabs\s*\? "grid-cols-3"/);
  assert.match(block("ke-flat-tabs"), /\[data-bar="guest"\] > div \{\s*grid-template-columns: repeat\(3, minmax\(0, 1fr\)\);/);
  // A signed-in parent keeps five.
  const parent = bar.slice(bar.indexOf('{kind === "parent" && !storeTabs ? ('), bar.indexOf('{kind === "guest" && !storeTabs ? ('));
  assert.deepEqual([...parent.matchAll(/marker="([a-z-]+)"/g)].map((m) => m[1]).slice(0, 5), ["explore", "saved", "bookings", "messages", "me"]);
});

test("the search stays with you: a small pill appears only while the real bar is out of view", () => {
  assert.match(home, /<MobileSearchHome[\s\S]*?follow=\{chrome\.role === "guest" && !chrome\.pending \? "guest" : "account"\}/);
  assert.match(search, /new IntersectionObserver\(/);
  // Drawn only when the bar has left through the top and the search sheet is closed.
  assert.match(search, /\{follow && away && !open && typeof document !== "undefined"\s*\? createPortal\(/);
  assert.match(search, /data-ke="msv2-follow-pill"[\s\S]*?onClick=\{openSheet\}/);
  assert.match(search, /aria-label=\{filled \? `\$\{t\("msv2FindNear"\)\}: \$\{filled\}` : t\("msv2FindNear"\)\}/);
  // The parent desk uses the same search component and does not ask for it.
  assert.doesNotMatch(src("src/components/parent-desk.tsx"), /follow=/);
  const rules = block("ke-search-follow");
  assert.match(rules, /\.ke-search-follow \{\s*position: fixed;\s*top: max\(var\(--ke-follow-top, 0px\), var\(--ke-view-as-h, 0px\)\);/);
  assert.match(rules, /padding-top: calc\(8px \+ var\(--ke-safe-top, env\(safe-area-inset-top, 0px\)\)\);/);
  // A visitor on a wide website window: in the middle of the header, as on Airbnb.
  assert.match(rules, /@media \(min-width: 1280px\) and \(hover: hover\) and \(pointer: fine\) \{[\s\S]*?\.ke-search-follow\[data-follow="guest"\] \{\s*top: var\(--ke-view-as-h, 0px\);\s*left: 50%;[\s\S]*?height: 72px;/);
  // It only fades in, and only for people who have not asked for less motion.
  assert.match(rules, /@media \(prefers-reduced-motion: no-preference\) \{\s*\.ke-search-follow \{\s*animation:/);
  assert.doesNotMatch(rules, /scroll-behavior|onscroll|transition: top/);
});

test("the new blocks sit before the clean-look rules", () => {
  const clean = css.indexOf("Clean look. Every rule below");
  for (const name of ["ke-website-bottom", "ke-search-follow"]) assert.ok(css.indexOf(`/* ${name}:end */`) < clean, name);
});
