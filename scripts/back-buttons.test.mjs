import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { BACK_REDIRECTS, BACK_ROOTS, logicalBackParent } from "../src/lib/back-parent.ts";
import { stripLocalePrefix } from "../src/lib/locale-path.ts";
import { resolveHistoryBack } from "../src/lib/screen-history.ts";

const parent = (pathname, search, options) => logicalBackParent({ pathname, search, ...options });
const href = (pathname, search, options) => parent(pathname, search, options)?.href;

test("cold links return to their logical parents, preserving the French URL and listing city", () => {
  assert.deepEqual(parent("/daycare/test", {}, { city: "Winnipeg", province: "MB" }), {
    href: "/search?q=Winnipeg%2C+MB", labelKey: "backSearchResults",
  });
  assert.equal(href("/fr/daycare/test", {}, { city: "Montréal", province: "QC" }), "/fr/recherche?q=Montr%C3%A9al%2C+QC");
  assert.equal(href("/fr/daycare/city/quebec", {}, { city: "Québec" }), "/fr/recherche?q=Qu%C3%A9bec");
  assert.equal(href("/fr/aide"), "/fr/menu");
  assert.equal(href("/claim", {}, { website: true }), "/");
  assert.equal(href("/menu", { screen: "account" }), "/menu");
  assert.equal(href("/menu", { section: "legal" }), "/menu");
  assert.equal(href("/menu", { screen: "earnings", view: "payouts" }), "/menu?screen=earnings");
  assert.equal(href("/provider", { desk: "requests" }), "/provider?desk=today");
  assert.equal(href("/provider/absence"), "/provider?desk=today");
  assert.equal(href("/fr/parent", { tab: "children" }), "/fr/parent");
  assert.equal(href("/fr/parent/child-profile"), "/fr/parent");
  assert.equal(href("/pay/bill/123"), "/parent?tab=payments");
  assert.equal(href("/fr/invoices/123"), "/fr/parent?tab=payments");
  assert.equal(href("/fr/reset-password", { from: "gov" }), "/fr/gov/login");
  assert.equal(href("/login", { next: "/parent?tab=payments" }), "/");
  assert.equal(href("/login", { next: "/daycare/test" }), "/daycare/test");
});

test("same-tab history wins only when there is a distinct preceding KidEase entry", () => {
  const base = { index: 4, currentHref: "/daycare/test", fallbackHref: "/search?q=Winnipeg", fallbackLabelKey: "backSearchResults" };
  const prev = { href: "/search?ages=infant&q=Winnipeg", labelKey: "backSearchResults" };
  assert.deepEqual(resolveHistoryBack({ ...base, crumbs: new Map([[3, prev]]) }), { via: "history", ...prev });
  assert.deepEqual(resolveHistoryBack({ ...base, index: 0, browserPrevious: prev }), { via: "history", ...prev });
  for (const browserPrevious of [undefined, { ...prev, href: base.currentHref },
    { ...prev, href: "https://google.com/" }, { ...prev, href: "//google.com/" }]) {
    assert.equal(resolveHistoryBack({ ...base, crumbs: new Map(), browserPrevious }).via, "fallback");
  }
  assert.equal(resolveHistoryBack({ ...base, browserPrevious: prev, canUsePrevious: () => false }).via, "fallback");
});

test("tab and overview roots have no route back", () => {
  for (const path of [...BACK_ROOTS, "/menu", "/parent", "/provider", "/fr/recherche"]) {
    assert.equal(parent(path), null, path);
  }
  for (const tab of ["explore", "saved", "enrolled"]) assert.equal(parent("/parent", { tab }), null, tab);
  assert.equal(parent("/provider", { desk: "today" }), null);
});

test("every file route is under the shared back placement or has an explicit reason to omit it", () => {
  const source = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");
  const routeDir = new URL("../src/routes/", import.meta.url);
  const counts = { covered: 0, roots: 0, redirects: 0, closed: 0, layouts: 0 };
  for (const filename of readdirSync(routeDir, { recursive: true })) {
    if (!filename.endsWith(".tsx") || filename === "__root.tsx") continue;
    const file = source(`src/routes/${filename}`);
    const routeId = file.match(/createFileRoute\("([^"]+)"\)/)?.[1];
    assert.ok(routeId, filename);
    const path = routeId.replace(/_(?=\/|$)/g, "");
    const bare = stripLocalePrefix(path);
    const redirect = path === "/fr/admin" || BACK_REDIRECTS.includes(bare);
    const root = [...BACK_ROOTS, "/menu", "/parent", "/provider"].includes(bare);
    const closed = bare === "/experiments";
    const layout = path.replace(/\/$/, "") === path && bare === "/pay" && filename === "pay.tsx";
    const resolved = parent(path.replace(/\$\w+/g, "example"));
    if (redirect || root || closed) assert.equal(resolved, null, filename);
    else assert.ok(resolved && resolved.href.startsWith("/"), filename);
    counts[redirect ? "redirects" : root ? "roots" : closed ? "closed" : layout ? "layouts" : "covered"]++;
  }
  assert.match(source("src/routes/__root.tsx"), /<RouteBack placement="standalone" \/>[\s\S]*?<Outlet \/>/);
  assert.match(source("src/components/shell.tsx"), /<RouteBack placement="app"[\s\S]*?<DesktopRouteBack/);
  assert.match(source("src/components/desk-header.tsx"), /<RouteBack placement="app"[\s\S]*?data-ke="header-logo"/);
  assert.match(source("src/components/shell-lite.tsx"), /<DeskHeaderChrome[\s\S]*?<DesktopRouteBack/);
  assert.match(source("src/components/menu-leaf-back.tsx"), /logicalBackParent\([\s\S]*?<HistoryBack/);
  console.log("Route file coverage", counts);
});
