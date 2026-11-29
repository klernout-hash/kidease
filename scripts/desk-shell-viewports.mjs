/**
 * Desk routes keep one shell at phone, tablet, and wide landscape sizes.
 * Old chrome (second menu, government menu bar, marketing home) must not show.
 * The shell header keeps the language switch and the Menu control.
 */

const VIEWPORTS = [
  { name: "phone-390", width: 390, height: 844, rail: false },
  { name: "phone-402", width: 402, height: 874, rail: false },
  { name: "tablet-portrait", width: 744, height: 1133, rail: true },
  { name: "tablet-landscape", width: 1133, height: 744, rail: true },
  { name: "wide-landscape", width: 1920, height: 1200, rail: true },
];

const ROUTES = [
  { desk: "guest", path: "/" },
  { desk: "guest-search", path: "/search" },
  { desk: "guest-menu", path: "/menu" },
  { desk: "guest-help", path: "/help" },
  { desk: "guest-claim", path: "/claim" },
  { desk: "parent", path: "/parent" },
  { desk: "daycare", path: "/provider" },
  { desk: "admin", path: "/admin" },
  { desk: "government", path: "/gov" },
];

export async function runDeskShellPass(browser, base) {
  const problems = [];
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  const page = await context.newPage();
  for (const vp of VIEWPORTS) {
    await page.setViewportSize({ width: vp.width, height: vp.height });
    for (const route of ROUTES) {
      const label = `${vp.name} ${route.desk}`;
      try {
        const res = await page.goto(new URL(route.path, base).href, { waitUntil: "domcontentloaded", timeout: 25000 });
        if ((res?.status() ?? 0) >= 500) {
          problems.push(`${label} status ${res?.status()}`);
          continue;
        }
        const found = await page.evaluate((rail) => {
          window.dispatchEvent(new Event("resize"));
          const root = document.documentElement;
          const notes = [];
          if (root.dataset.desk !== "1") notes.push(`desk ${root.dataset.desk || "missing"}`);
          if (root.dataset.channel !== "app") notes.push(`channel ${root.dataset.channel || "missing"}`);
          const path = location.pathname.replace(/^\/fr(?=\/|$)/, "") || "/";
          const login = path === "/login" || path.startsWith("/login/");
          const bar = document.querySelector("[data-ke='app-tab-bar']");
          const shell = document.querySelector("[data-ke-shell='desk']");
          if (!shell) notes.push("shell missing");
          // Unsigned parent and daycare routes land on sign-in. That form has no tab bar.
          if (!bar && !login) notes.push("tab bar missing");
          else if (bar && !login) {
            const box = bar.getBoundingClientRect();
            const style = getComputedStyle(bar);
            if (style.display === "none" || box.height < 8) notes.push("tab bar hidden");
            else if (rail) {
              if (box.width > 160 || box.height < window.innerHeight * 0.7 || box.left > 24) {
                notes.push(`not a side rail ${Math.round(box.width)}x${Math.round(box.height)} at ${Math.round(box.left)}`);
              }
            } else if (box.bottom < window.innerHeight - 2 || box.width < window.innerWidth * 0.8) {
              notes.push(`not a bottom bar bottom=${Math.round(box.bottom)} width=${Math.round(box.width)}`);
            }
          }
          const old = ["desk-desktop-nav", "gov-menu"];
          for (const marker of old) {
            const el = document.querySelector(`[data-ke='${marker}']`);
            if (!el) continue;
            const shown = getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 0;
            if (shown) notes.push(`old chrome ${marker}`);
          }
          const shown = (el) => el && getComputedStyle(el).display !== "none" && el.getBoundingClientRect().height > 8;
          for (const marker of ["menu-trigger", "header-care-categories", "help-button"]) {
            const el = document.querySelector(`header [data-ke='${marker}']`);
            if (shown(el)) notes.push(`old header ${marker}`);
          }
          const headerLang = document.querySelector("header select.ke-lang-select");
          if (shown(headerLang)) notes.push("old header language");
          const signIn = document.querySelector("header [data-ke='header-login'], header [data-ke='header-avatar']");
          if (!shown(signIn)) notes.push("header sign-in missing");
          if (path === "/menu" || path === "/help" || path === "/claim") {
            const main = document.querySelector("main");
            const mainBox = main ? main.getBoundingClientRect() : null;
            const railW = rail && bar ? bar.getBoundingClientRect().width : 0;
            if (mainBox && mainBox.width < window.innerWidth - railW - 80) notes.push(`narrow ${Math.round(mainBox.width)}`);
          }
          if (!login && bar) {
            const box = bar.getBoundingClientRect();
            if (!rail && box.bottom < window.innerHeight - 8) notes.push(`tab not pinned ${Math.round(box.bottom)}`);
          }
          const marketing = document.querySelector(".ke-home-web");
          if (marketing && getComputedStyle(marketing).display !== "none") notes.push("marketing home visible");
          return notes;
        }, vp.rail);
        for (const note of found) problems.push(`${label} ${note}`);
      } catch (err) {
        problems.push(`${label} ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
      }
    }
  }
  await context.close();
  return problems;
}
