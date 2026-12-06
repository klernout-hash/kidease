// Desktop header contract at 1512px with the production CSS.
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, before, describe, test } from "node:test";
import { daycareHeaderGeometry, daycareHeaderWidths } from "./fixtures/daycare-header-geometry.mjs";
import {
  BOTTOM_BAR_TABS,
  DAYCARE_HEADER_TABS,
  accountMenuPanel,
  accountMenuPlan,
  accountMenuUnreadRows,
  websiteHeaderAccount,
  websiteHeaderTabs,
} from "../src/lib/website-header.ts";

const src = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

const NOT_DAYCARE = ["visitor", "parent", "staff", "admin", "government"];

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
  // A visitor and a parent get the grouped Menu panel (approved 5 Dec 2026); every older row is still in it.
  for (const marker of ["sign-in", "create-account", "claim", "help", "language", "saved"]) assert.ok(rows("visitor").includes(marker), `visitor ${marker}`);
  for (const marker of ["messages", "tours", "saved", "profile", "account", "claim", "help", "sign-out", "language", "payments", "pay", "delete-account"]) {
    assert.ok(rows("parent").includes(marker), `parent ${marker}`);
  }
  // A daycare gets the grouped Menu panel too: Your centre, Compliance and funding, Account (approved 5 Dec 2026).
  for (const marker of ["profile", "see-as-parent", "hours-spots", "team", "licence-documents", "badges", "earnings", "inspection-sync", "subsidy", "account", "notifications", "language", "help", "legal", "sign-out", "delete-account"]) {
    assert.ok(rows("daycare").includes(marker), `daycare ${marker}`);
  }
  assert.equal(rows("daycare").filter((marker) => marker === "badges").length, 1, "Badges once");
  // The four centred tabs are not repeated in a daycare's list.
  for (const tab of DAYCARE_HEADER_TABS) assert.ok(!rows("daycare").includes(tab), tab);
  // Unread counts sit on Messages and Tours for parents; a daycare's sits on its Messages tab.
  assert.deepEqual([...accountMenuUnreadRows("parent")], ["messages", "tours"]);
  assert.deepEqual([...accountMenuUnreadRows("daycare")], []);
});

test("the grouped Menu panel for a visitor, a parent and a daycare, as approved", () => {
  const ids = (panel) => panel.groups.map((group) => group.id);
  const visitor = accountMenuPanel("visitor");
  const parent = accountMenuPanel("parent");
  assert.deepEqual(visitor.cards, ["sign-in", "claim"]);
  assert.deepEqual(ids(visitor), ["find-care", "settings", "help", "legal"]);
  assert.deepEqual(visitor.footer, []);
  assert.deepEqual(ids(parent), ["find-care", "your-care", "your-family", "settings", "help", "legal"]);
  assert.deepEqual(parent.footer, ["sign-out", "delete-account"]);
  const rowsOf = (panel) => panel.groups.flatMap((group) => group.rows);
  // Blocked list is a parent row only; Wallet's Pay and Payments stay; there is no Upgrade or My plan.
  assert.ok(!rowsOf(visitor).includes("blocked"));
  assert.ok(rowsOf(parent).includes("blocked"));
  assert.ok(rowsOf(parent).includes("pay") && rowsOf(parent).includes("payments"));
  for (const panel of [visitor, parent]) for (const marker of rowsOf(panel)) assert.ok(!/upgrade|plan/.test(marker), marker);
  // No row twice in one panel.
  for (const panel of [visitor, parent]) {
    const all = [...panel.cards, ...rowsOf(panel), ...panel.footer];
    assert.equal(new Set(all).size, all.length);
  }
  const daycare = accountMenuPanel("daycare");
  assert.deepEqual(daycare.cards, ["profile", "see-as-parent"]);
  assert.deepEqual(ids(daycare), ["your-centre", "compliance", "account"]);
  assert.deepEqual(daycare.footer, ["sign-out", "delete-account"]);
  for (const marker of rowsOf(daycare)) assert.ok(!/upgrade|plan/.test(marker), marker);
  // Staff, admin and government keep their own lists.
  for (const account of ["staff", "admin", "government"]) assert.equal(accountMenuPanel(account), null, account);
});

test("the panel component draws every row from the plan and keeps the unread counts", () => {
  const pill = src("src/components/account-menu-pill.tsx");
  assert.match(pill, /accountMenuPanel\(account\)/);
  assert.match(pill, /data-ke="account-menu"/);
  const panel = src("src/components/account-menu-panel.tsx");
  assert.match(panel, /data-ke="account-menu-panel"/);
  assert.match(panel, /data-nav=\{row\.marker\}/);
  assert.match(panel, /marker="account-menu-count"/);
  assert.doesNotMatch(panel, /upgrade|My plan/i);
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
      assert.match(before, /data-ke="(?:desk-guest-header|website-header-row)"[\s\S]*<DeskHeaderChrome/, file);
    }
  }
  const chrome = src("src/components/desk-header.tsx");
  assert.match(chrome, /website \? !signedIn : showForDaycares/);
  assert.deepEqual(
    [...chrome.split("export function StandaloneSiteHeader")[0].matchAll(/<(\w+)\b/g)].map((match) => match[1]),
    ["div", "RouteBack", "Link", "BrandMark", "div", "Link", "NotificationBell", "AccountMenuPill", "NotificationBell", "HeaderAccount", "Link", "LogIn", "DeskMenuPill", "DeskMenuButton"],
    "all shared header elements must be covered by this contract",
  );
  assert.match(chrome, /<RouteBack placement="app"/);
  // Public pages draw the same header row on the website.
  assert.match(src("src/components/shell.tsx"), /data-ke="website-header-row" className="hidden">\s*<DeskHeaderChrome/);
  // Pages outside the shell use the same header too.
  for (const file of ["src/components/compliance/frame.tsx", "src/components/gov/gov-login.tsx"]) {
    const page = src(file);
    assert.match(page, /<StandaloneSiteHeader /, file);
    assert.doesNotMatch(page, /<header/, file);
  }
});

function tabsMarkup(account, withUnread) {
  const bar = BARS[account];
  const header = new Set(websiteHeaderTabs(account));
  const tabs = bar.tabs
    .map(([marker, label]) => {
      const badge = withUnread && marker === "messages"
        ? '<span data-ke="tab-web-badge" style="display:none;min-width:20px;height:20px">99+</span>'
        : "";
      return `<a href="#${marker}" data-ke="app-tab" data-nav="${marker}"${header.has(marker) ? ' data-header-tab=""' : ""}><span><svg width="20" height="20"></svg></span><span>${label}${badge}</span></a>`;
    })
    .join("");
  return `<nav data-ke="app-tab-bar" data-bar="${bar.kind}"${header.size ? ' data-website-tabs=""' : ""} class="ke-app-only"><div>${tabs}</div></nav>`;
}

function pageMarkup(account, shell, withUnread) {
  const signedIn = account !== "visitor";
  const work = ["daycare", "staff", "admin", "government"].includes(account);
  const right = `${signedIn ? "" : '<a href="/claim" data-ke="list-your-daycare">For daycares</a>'}${signedIn ? '<a href="/notifications" data-ke="notification-bell">Bell</a>' : ""}<a href="/menu" data-ke="desk-menu-button" data-menu="account-pill" aria-label="Account menu"><svg width="18" height="18"></svg><span data-ke="header-avatar"></span></a>`;
  const guest = `<div data-ke="${shell === "site" ? "website-header-row" : "desk-guest-header"}"${work && shell === "desk" ? ' data-overlay="1"' : ""}><div class="ke-gutter" style="display:flex;align-items:center;justify-content:space-between"><a href="/" data-ke="header-logo" aria-label="KidEase">KidEase</a><div>${right}</div></div></div>`;
  const workRow = work && (account === "daycare" || shell === "desk") ? '<div data-ke="desk-work-header"><details><summary class="switcher" data-ke="centre-switcher">Centre</summary></details><label class="search"><input type="search" data-ke="desk-work-search"></label><a href="/notifications" data-ke="notification-bell">Bell</a></div>' : "";
  return `<div data-ke="shell-frame" data-ke-shell="${shell}"><header class="ke-site-header">${guest}${account === "daycare" ? workRow : ""}${shell === "site" ? '<div data-ke="site-header-row"><button>Menu</button></div>' : ""}</header>${account === "daycare" ? "" : workRow.replace('<a href="/notifications" data-ke="notification-bell">Bell</a>', "")}<div data-ke="page"><main><h1>Page</h1></main></div>${tabsMarkup(account, withUnread)}</div>`;
}

describe("desktop widths in Chromium with the real styles.css", () => {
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

  async function draw(account, shell, { width = 1512, withUnread = false } = {}) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.route("**/*", (route) => route.abort("blockedbyclient"));
    const page = await context.newPage();
    await page.setContent(
      `<!doctype html><html lang="en" data-desk="${shell === "desk" ? "1" : "0"}" data-channel="${shell === "desk" ? "app" : "website"}" data-runtime="web" data-theme="light" data-resolved-theme="light"><head><style>${css}</style></head><body style="margin:0">${pageMarkup(account, shell, withUnread)}</body></html>`,
    );
    const seen = await page.evaluate(() => {
      const visible = (el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return box.width > 0 && box.height > 0 && style.visibility !== "hidden" && style.display !== "none";
      };
      const tabs = [...document.querySelectorAll('[data-ke="app-tab"]')]
        .filter((el) => !el.closest('[data-ke="account-menu"]') && visible(el))
        .map((el) => ({ label: el.textContent.trim(), top: el.getBoundingClientRect().top }));
      const controls = [...document.querySelectorAll("header a, header button, header input, header select, header summary, header [tabindex]")]
        .filter(visible)
        .map((el) => el.getAttribute("data-ke") || el.textContent.trim() || el.tagName);
      return { tabs, controls };
    });
    if (withUnread) seen.geometry = await page.evaluate(daycareHeaderGeometry);
    await context.close();
    return seen;
  }

  test("the public and desk shells show only the approved header controls for each account", async (t) => {
    if (!browser) return t.skip("Chromium is not installed here");
    for (const account of Object.keys(BARS)) {
      for (const shell of ["site", "desk"]) {
        const seen = await draw(account, shell);
        const controls = [
          "header-logo",
          account === "visitor" ? "list-your-daycare" : "notification-bell",
          "desk-menu-button",
          ...(account === "daycare" ? ["centre-switcher", "desk-work-search"] : []),
        ];
        assert.deepEqual(seen.controls, controls, `${account} / ${shell}`);
        assert.deepEqual(seen.tabs.map(({ label }) => label), account === "daycare" ? ["Today", "Calendar", "Listings", "Messages"] : [], `${account} / ${shell}`);
        for (const tab of seen.tabs) assert.ok(tab.top < 72, `${tab.label} sits in the top header line`);
      }
    }
  });

  test("the daycare tabs stay centred and the unread count clears the Messages icon and text", async (t) => {
    if (!browser) return t.skip("Chromium is not installed here");
    for (const width of daycareHeaderWidths) {
      const { geometry } = await draw("daycare", "desk", { width, withUnread: true });
      assert.ok(geometry, `missing header elements at ${width}px`);
      assert.ok(geometry.offset <= 4, `offset ${geometry.offset}px at ${width}px`);
      assert.ok(geometry.clearsSides, `tabs overlap side controls at ${width}px`);
      assert.equal(geometry.count, "99+", `${width}px`);
      assert.equal(geometry.overlapsIcon, false, `${width}px`);
      assert.equal(geometry.overlapsLabel, false, `${width}px`);
    }
  });
});
