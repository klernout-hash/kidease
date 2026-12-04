// One header on every page of the website (Kyle, 4 Dec 2026, 16:12 and 16:18):
//  "the laptop/desktop header must be the same on every page for every account type,
//   Airbnb style. No tab links in the header for anyone." Daycares keep exactly four
//   centred tabs: Today, Calendar, Listings, Messages, and nothing else.
// This test draws the header at 1512px wide in Chromium with the real styles.css, for a
// visitor, a parent, centre staff, admin, government and a daycare, and counts the tab
// links that show outside the menu pill's list.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import {
  BOTTOM_BAR_TABS,
  DAYCARE_HEADER_TABS,
  accountMenuPlan,
  accountMenuUnreadRows,
  websiteHeaderAccount,
  websiteHeaderTabs,
} from "../src/lib/website-header.ts";

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

const NOT_DAYCARE = ["visitor", "parent", "staff", "admin", "government"];
const TAB_WORDS = ["Explore", "Saved", "Tours", "Messages", "Me", "Profile", "Today", "Listings", "Calendar", "Menu", "My room", "Overview", "Queue", "Centres", "Users", "Inspections", "Reports"];

// What each account's bottom bar draws (app-tab-bar.tsx), marker and English label.
const BARS = {
  visitor: { kind: "guest", staff: false, tabs: [["explore", "Explore"], ["saved", "Saved"], ["profile", "Profile"]] },
  parent: { kind: "parent", staff: false, tabs: [["explore", "Explore"], ["saved", "Saved"], ["bookings", "Tours"], ["messages", "Messages"], ["me", "Me"]] },
  staff: { kind: "daycare", staff: true, tabs: [["today", "Today"], ["room", "My room"], ["messages", "Messages"], ["me", "Me"]] },
  admin: { kind: "admin", staff: false, tabs: [["overview", "Overview"], ["queue", "Queue"], ["centres", "Centres"], ["users", "Users"], ["menu", "Menu"]] },
  government: { kind: "government", staff: false, tabs: [["overview", "Overview"], ["centres", "Centres"], ["inspections", "Inspections"], ["reports", "Reports"], ["menu", "Menu"]] },
  daycare: { kind: "daycare", staff: false, tabs: [["today", "Today"], ["calendar", "Calendar"], ["listings", "Listings"], ["messages", "Messages"], ["menu", "Menu"]] },
};

test("the plan: no header tabs for anyone but a daycare, whose four are Today, Calendar, Listings, Messages", () => {
  for (const account of NOT_DAYCARE) assert.deepEqual([...websiteHeaderTabs(account)], [], account);
  assert.deepEqual([...websiteHeaderTabs("daycare")], ["today", "calendar", "listings", "messages"]);
  assert.deepEqual([...DAYCARE_HEADER_TABS], ["today", "calendar", "listings", "messages"]);
  for (const [account, bar] of Object.entries(BARS)) assert.equal(websiteHeaderAccount(bar.kind, bar.staff), account);
  for (const [, bar] of Object.entries(BARS)) for (const [marker] of bar.tabs) assert.ok(BOTTOM_BAR_TABS.includes(marker), marker);
});

test("the menu pill's list for each account, as approved", () => {
  const rows = (account) => accountMenuPlan(account).filter((marker) => marker !== "sep");
  assert.deepEqual(rows("visitor"), ["sign-in", "create-account", "claim", "help", "language"]);
  assert.deepEqual(rows("parent"), ["messages", "tours", "saved", "profile", "account", "claim", "help", "sign-out"]);
  assert.deepEqual(rows("daycare"), ["team", "licence-documents", "earnings", "see-as-parent", "account", "help", "sign-out"]);
  // The four centred tabs are not repeated in a daycare's list.
  for (const tab of DAYCARE_HEADER_TABS) assert.ok(!rows("daycare").includes(tab), tab);
  // Unread counts sit on Messages and Tours for parents; a daycare's sits on its Messages tab.
  assert.deepEqual([...accountMenuUnreadRows("parent")], ["messages", "tours"]);
  assert.deepEqual([...accountMenuUnreadRows("daycare")], []);
});

test("nothing becomes unreachable: every tab a laptop lost is in the header or the list", () => {
  // Bottom-bar marker -> where it lives on the website now.
  const home = { explore: "logo", me: "menu", profile: "menu", menu: "menu", bookings: "tours" };
  for (const [account, bar] of Object.entries(BARS)) {
    const header = new Set(websiteHeaderTabs(account));
    const list = new Set(accountMenuPlan(account));
    for (const [marker] of bar.tabs) {
      const target = home[marker] ?? marker;
      if (target === "logo" || header.has(target)) continue;
      // The pill itself is the link to the full Menu for a visitor, parent and daycare.
      if (target === "menu" && (list.has("menu") || list.has("profile") || list.has("language") || account === "daycare")) continue;
      // A visitor's Saved asks them to sign in first; Sign in is the list's first row.
      if (account === "visitor" && marker === "saved" && list.has("sign-in")) continue;
      assert.ok(list.has(target), `${account}: ${marker} is not reachable`);
    }
  }
});

test("the header code draws the plan: tab bar marks, shells and standalone pages", () => {
  const bar = src("src/components/app-tab-bar.tsx");
  assert.match(bar, /websiteHeaderTabs\(websiteHeaderAccount\(kind, staffDesk\)\)/);
  assert.match(bar, /data-website-tabs=\{headerTabs\.length \? "" : undefined\}/);
  for (const tab of DAYCARE_HEADER_TABS) assert.match(bar, new RegExp(`headerTab=\\{headerTabs\\.includes\\("${tab}"\\)\\}`));
  assert.equal((bar.match(/headerTab=\{/g) ?? []).length, 4, "only the daycare's four tabs can show in the header");
  const pill = src("src/components/account-menu-pill.tsx");
  assert.match(pill, /accountMenuPlan\(account\)/);
  assert.match(pill, /data-ke="account-pill-dot"/);
  assert.match(pill, /marker="account-menu-count"/);
  // Every shell draws the logo row first, then the work desk's switcher row.
  for (const file of ["src/components/shell.tsx", "src/components/shell-lite.tsx"]) {
    const shell = src(file);
    for (const match of shell.matchAll(/<DeskWorkHeader \/>/g)) {
      const before = shell.slice(Math.max(0, match.index - 400), match.index);
      assert.match(before, /data-ke="desk-guest-header"[\s\S]*<DeskHeaderChrome/, file);
    }
  }
  // Public pages draw the same header row on the website.
  assert.match(src("src/components/shell.tsx"), /data-ke="website-header-row" className="hidden">\s*<DeskHeaderChrome/);
  // Pages outside the shell use the same header too.
  for (const file of ["src/components/compliance/frame.tsx", "src/components/gov/gov-login.tsx"]) {
    const page = src(file);
    assert.match(page, /<StandaloneSiteHeader /, file);
    assert.doesNotMatch(page, /<header/, file);
  }
});

function tabsMarkup(account) {
  const bar = BARS[account];
  const header = new Set(websiteHeaderTabs(account));
  const tabs = bar.tabs
    .map(([marker, label]) => `<a href="#${marker}" data-ke="app-tab" data-nav="${marker}"${header.has(marker) ? ' data-header-tab=""' : ""}><span><svg width="20" height="20"></svg></span><span>${label}</span></a>`)
    .join("");
  return `<nav data-ke="app-tab-bar" data-bar="${bar.kind}"${header.size ? ' data-website-tabs=""' : ""} class="ke-app-only"><div>${tabs}</div></nav>`;
}

function pageMarkup(account) {
  const signedIn = account !== "visitor";
  const work = ["daycare", "staff", "admin", "government"].includes(account);
  const right = `${signedIn ? "" : '<a href="/claim" data-ke="for-daycares">For daycares</a>'}${signedIn ? '<a href="/notifications" data-ke="notification-bell">Bell</a>' : ""}<a href="/menu" data-ke="desk-menu-button" data-menu="account-pill" aria-label="Account menu"><svg width="18" height="18"></svg><span data-ke="header-avatar"></span></a>`;
  const guest = `<div data-ke="desk-guest-header"${work ? ' data-overlay="1"' : ""}><div class="ke-gutter"><a href="/" data-ke="header-logo" aria-label="KidEase">KidEase</a><div>${right}</div></div></div>`;
  const workRow = work ? '<div data-ke="desk-work-header"><details><summary class="switcher">Centre</summary></details><label class="search"><input type="search"></label><a href="/notifications" data-ke="notification-bell">Bell</a></div>' : "";
  return `<div data-ke="shell-frame" data-ke-shell="desk"><header class="ke-site-header">${guest}${workRow}</header><div data-ke="page"><main><h1>Page</h1></main></div>${tabsMarkup(account)}</div>`;
}

describe("at 1512px wide, in Chromium with the real styles.css", () => {
  let browser = null;
  let css = "";
  before(async () => {
    try {
      const { chromium } = await import("playwright");
      browser = await chromium.launch({ headless: true });
    } catch {
      browser = null;
    }
    // Tailwind's own at-rules mean nothing to a browser; the plain rules are what we test.
    css = src("src/styles.css").replace(/@import[^;]+;/g, "");
  });
  after(async () => {
    await browser?.close();
  });

  async function draw(account, path = "/") {
    const context = await browser.newContext({ viewport: { width: 1512, height: 900 } });
    await context.route("**/*", (route) => route.abort("blockedbyclient"));
    const page = await context.newPage();
    await page.setContent(
      `<!doctype html><html lang="en" data-desk="1" data-channel="app" data-runtime="web" data-theme="light" data-resolved-theme="light"><head><style>${css}</style></head><body>${pageMarkup(account)}</body></html>`,
    );
    const seen = await page.evaluate((words) => {
      const visible = (el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      };
      const tabs = [...document.querySelectorAll('[data-ke="app-tab"]')]
        .filter((el) => !el.closest('[data-ke="account-menu"]') && visible(el))
        .map((el) => ({ label: el.textContent.trim(), top: el.getBoundingClientRect().top }));
      const logo = document.querySelector('[data-ke="header-logo"]');
      const header = document.querySelector("header.ke-site-header");
      const bells = [...document.querySelectorAll('[data-ke="notification-bell"]')].filter(visible).length;
      const looseWords = [...document.querySelectorAll("header a, nav a")]
        .filter((el) => visible(el) && !el.closest('[data-ke="app-tab-bar"]') && words.includes(el.textContent.trim()))
        .map((el) => el.textContent.trim());
      return {
        tabs,
        logo: Boolean(logo && visible(logo)),
        pill: visible(document.querySelector('[data-menu="account-pill"]')),
        headerBottom: header.getBoundingClientRect().bottom,
        bells,
        looseWords,
      };
    }, TAB_WORDS);
    await context.close();
    return { path, ...seen };
  }

  test("visitor, parent, centre staff, admin and government: no tab links in the header", async (t) => {
    if (!browser) return t.skip("Chromium is not installed here");
    for (const account of NOT_DAYCARE) {
      const seen = await draw(account);
      assert.deepEqual(seen.tabs.map((tab) => tab.label), [], `${account} shows header tabs`);
      assert.deepEqual(seen.looseWords, [], `${account} shows tab words in the header`);
      assert.ok(seen.logo, `${account}: the logo is on the header line`);
      assert.ok(seen.pill, `${account}: the menu pill shows`);
      assert.ok(seen.bells <= 1, `${account}: one bell at most`);
    }
  });

  test("daycare: exactly Today, Calendar, Listings, Messages, in the header line", async (t) => {
    if (!browser) return t.skip("Chromium is not installed here");
    const seen = await draw("daycare");
    assert.deepEqual(seen.tabs.map((tab) => tab.label), ["Today", "Calendar", "Listings", "Messages"]);
    for (const tab of seen.tabs) assert.ok(tab.top < 72, `${tab.label} sits in the top header line`);
    assert.deepEqual(seen.looseWords, []);
    assert.ok(seen.logo && seen.pill);
    assert.equal(seen.bells, 1, "one bell, beside the pill");
  });
});
