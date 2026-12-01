import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";
import { rejectAfter, withTimeout, withTimeoutFallback } from "../src/lib/timeout.ts";
import { settleSearchRead } from "../src/lib/search-retrieval.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

describe("boot settle helpers", () => {
  it("rejects and falls back instead of hanging", async () => {
    await assert.rejects(() => withTimeout(new Promise(() => {}), 20, "get-session-timeout"), /get-session-timeout/);
    assert.deepEqual(await withTimeoutFallback(new Promise(() => {}), 20, []), []);
    await assert.rejects(() => rejectAfter(10, "sql-timeout"), /sql-timeout/);
    assert.equal((await settleSearchRead(new Promise(() => {}), 10)).kind, "timeout");
    assert.equal((await settleSearchRead(Promise.reject(new Error("source unavailable")), 10)).kind, "error");
  });
});

describe("home / session / splash cannot stay pending forever", () => {
  it("root does not replace the document with pending UI; index pending is a skeleton", () => {
    const rootRoute = src("src/routes/__root.tsx");
    const index = src("src/routes/index.tsx");
    const pending = src("src/components/boot-pending.tsx");
    assert.doesNotMatch(rootRoute, /pendingComponent/);
    assert.match(rootRoute, /data-ke-mark/);
    assert.match(index, /pendingComponent: BootPending/);
    assert.match(index, /withTimeoutFallback/);
    assert.doesNotMatch(index, /homeLandPath/);
    assert.doesNotMatch(index, /DESK_LANDED_KEY/);
    assert.match(src("src/lib/desks.ts"), /kidease-desk-landed/);
    assert.match(pending, /could not finish loading/i);
    assert.match(pending, /BOOT_SETTLE_MS/);
    assert.match(pending, /PageSkeleton/);
    assert.doesNotMatch(pending, /<BrandMark/);
  });

  it("BrandMark pins width/height so a 673×893 PNG cannot cover the page", () => {
    const mark = src("src/components/brand-mark.tsx");
    assert.match(mark, /MARK_PX/);
    assert.match(mark, /width=\{px\}/);
    assert.match(mark, /height=\{px\}/);
    assert.match(mark, /maxWidth: px/);
    assert.match(mark, /data-ke-mark/);
  });

  it("useSession times out so desks do not sit on Loading", () => {
    const hook = src("src/lib/auth/use-current-user.ts");
    assert.match(hook, /SESSION_SETTLE_MS/);
    assert.match(hook, /useSettledUser/);
    assert.match(hook, /isPending && !expired/);
    assert.match(hook, /if \(expired\) return \{ user: lastUser, isPending: false \}/);
    const verify = src("src/lib/auth/verify.server.ts");
    assert.match(verify, /get-session-timeout/);
    assert.doesNotMatch(verify, /\.catch\(\s*\(\)\s*=>\s*null\s*\)/);
    assert.match(src("src/lib/server/role-route.ts"), /return \{ \.\.\.DEGRADED/);
    const account = src("src/routes/account.tsx");
    assert.doesNotMatch(account, /updateUser\(\{\s*name:/);
    assert.match(account, /updateUser\(\{\s*image:/);
    const authApi = src("src/routes/api/auth/$.ts");
    assert.match(authApi, /get-session/);
    assert.doesNotMatch(authApi, /session: null, user: null/);
  });

  it("featured + ranking overlays bound Neon so PR 70 cannot hang the home loader", () => {
    const daycares = src("src/lib/server/daycares.ts");
    const quality = src("src/lib/server/quality.ts");
    const rank = src("src/lib/server/rank.ts");
    const db = src("src/lib/db.ts");
    assert.match(db, /getSqlWithin/);
    assert.match(daycares, /withTimeoutFallback\(loadFeatured/);
    assert.match(daycares, /settleSearchRead\(runSearch\(searched\), LOADER_SETTLE_MS\)/);
    assert.match(daycares, /combineSearchReads\(full, live\)/);
    assert.match(quality, /getSqlWithin/);
    assert.match(rank, /getSqlWithin/);
  });

  it("NativeBoot never mounts a full-screen BrandMark", () => {
    const boot = src("src/components/native-boot.tsx");
    assert.doesNotMatch(boot, /<BrandMark/);
    assert.doesNotMatch(boot, /brand-mark/);
    assert.doesNotMatch(boot, /setSplash|splashArmed/);
    assert.match(boot, /hideNativeSplash/);
    assert.match(boot, /return null/);
  });

  it("service worker does not intercept documents or /assets/", () => {
    const sw = src("public/sw.js");
    assert.match(sw, /kidease-shell-v9/);
    assert.match(sw, /navigator\.onLine === false/);
    assert.match(sw, /startsWith\("\/_serverFn"\)/);
    assert.match(sw, /startsWith\("\/assets\/"\)/);
    assert.match(sw, /request\.mode === "navigate"/);
    assert.match(sw, /destination === "document"/);
    assert.doesNotMatch(sw, /NAVIGATE_MS/);
    assert.doesNotMatch(sw, /fetchWithTimeout/);
    assert.doesNotMatch(sw, /if \(cached\) return cached/);
    const assetCatch = sw.indexOf("if (!isChromeAsset(url)) return;");
    const after = sw.slice(assetCatch);
    assert.doesNotMatch(after, /caches\.match\("\/offline\.html"\)/);
  });

  it("shared apex cookie Domain is kidease.ca, never www, never on __Host-", () => {
    const cookies = src("src/lib/auth/cookies.ts");
    assert.match(cookies, /KIDEASE_COOKIE_DOMAIN = "kidease\.ca"/);
    assert.doesNotMatch(cookies, /KIDEASE_COOKIE_DOMAIN = "www\.kidease\.ca"/);
    assert.match(cookies, /never `www\.kidease\.ca`/);
    const extra = src("scripts/login-auth.test.mjs");
    assert.match(extra, /Domain=kidease\.ca/);
  });

  it("closed overlays cannot sit on the page and eat clicks", () => {
    const drawer = src("src/components/nav-drawer.tsx");
    const css = src("src/styles.css");
    const index = src("src/routes/index.tsx");
    const shell = src("src/components/shell.tsx");
    const footer = src("src/components/site-footer.tsx");
    const help = src("src/components/help-launcher-shell.tsx");
    assert.match(drawer, /typeof document === "undefined" \|\| !open/);
    assert.doesNotMatch(drawer, /hidden=\{!open\}/);
    assert.match(css, /html\[data-channel="website"\] \.ke-app-only/);
    assert.match(css, /html\[data-channel="app"\] \.ke-web-only/);
    assert.match(css, /\[hidden\]/);
    assert.match(css, /\[data-sonner-toaster\]/);
    assert.match(src("src/components/kidease-toaster.tsx"), /pointerEvents: "none"/);
    assert.match(index, /ke-web-only/);
    assert.match(index, /ke-app-only/);
    assert.match(shell, /AppTabBar/);
    assert.match(src("src/components/app-tab-bar.tsx"), /ke-app-only/);
    assert.match(src("src/components/shell-lite.tsx"), /AppTabBar/);
    assert.doesNotMatch(src("src/components/shell-lite.tsx"), /MenuAppTabs/);
    assert.doesNotMatch(footer, /ke-web-only/);
    assert.match(shell, /<SiteFooter \/>/);
    assert.equal((shell.match(/<SiteFooter/g) ?? []).length, 1);
    assert.match(help, /<button[\s\S]*min-h-11 min-w-11[\s\S]*<CircleHelp className="size-6"/);
    assert.doesNotMatch(help, /<CircleHelp[^>]*width=\{44\}/);
  });

  it("admin beforeLoad timeout goes to login, not home, so desk bounce cannot loop", () => {
    const gate = src("src/lib/server/admin-route.ts");
    const dest = src("src/lib/admin-desk-gate.ts");
    assert.match(gate, /adminDeskGateRedirect/);
    assert.match(gate, /admin-gate-timeout/);
    assert.match(dest, /Unauthorized/);
    assert.match(dest, /admin-gate-timeout/);
    assert.match(dest, /Two-factor verification required/);
  });
});
