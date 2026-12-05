/**
 * Desk routes keep one shell at phone, tablet, and wide landscape sizes.
 * The tabs are a bottom bar on phones and tablets and links in the top header on the
 * website (a mouse, 1024 wide and up). Old header chrome must not show.
 */

const VIEWPORTS = [
  { name: "phone-390", width: 390, height: 844 },
  { name: "phone-402", width: 402, height: 874 },
  { name: "tablet-portrait", width: 744, height: 1133 },
  { name: "tablet-landscape", width: 1133, height: 744 },
  { name: "wide-landscape", width: 1920, height: 1200 },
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
        if (vp.width >= 1024) {
          await page.locator('header [data-menu="account-pill"]:visible').waitFor({ timeout: 25000 });
        }
        const found = await page.evaluate(() => {
          window.dispatchEvent(new Event("resize"));
          const root = document.documentElement;
          const notes = [];
          const website = matchMedia("(min-width: 1024px) and (hover: hover) and (pointer: fine)").matches;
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
            // The website (a mouse, 1024 wide and up) has no bottom bar: the same tabs are
            // links in the top header (Kyle, 3 Dec 2026). Phones and tablets keep the bottom bar.
            // One header (Kyle, 4 Dec 2026): on the website only a daycare keeps tab links in
            // the header (data-website-tabs, src/lib/website-header.ts). A visitor, parent, centre
            // staff, admin and government have none; their links live in the menu pill.
            const noHeaderTabs = !bar.hasAttribute("data-website-tabs");
            if (website && noHeaderTabs) {
              if (style.display !== "none" && box.height >= 8) notes.push(`${bar.getAttribute("data-bar") || "account"} links in the website header`);
            } else if (style.display === "none" || box.height < 8) notes.push("tab bar hidden");
            else if (website) {
              if (box.top > 8 || box.height > 100) notes.push(`not a top nav top=${Math.round(box.top)} height=${Math.round(box.height)}`);
              const first = bar.querySelector("[data-ke='app-tab']");
              const mark = document.querySelector("header [data-ke-mark]");
              if (first && mark && first.getBoundingClientRect().left < mark.getBoundingClientRect().right) notes.push("top nav over the logo");
              const rightButtons = [...document.querySelectorAll("header [data-ke='list-your-daycare'], header [data-ke='header-login'], header [data-ke='header-avatar'], header [data-ke='notification-bell'], header [data-ke='desk-menu-button']")]
                .filter((el) => getComputedStyle(el).display !== "none" && el.getBoundingClientRect().width > 0);
              const rightEdge = Math.min(...rightButtons.map((el) => el.getBoundingClientRect().left), window.innerWidth);
              if (box.right > rightEdge + 1) notes.push(`top nav over the header buttons ${Math.round(box.right)}>${Math.round(rightEdge)}`);
            } else if (box.height > window.innerHeight * 0.5 || box.bottom < window.innerHeight - 2 || box.width < window.innerWidth * 0.8) {
              notes.push(`not a bottom bar bottom=${Math.round(box.bottom)} width=${Math.round(box.width)} height=${Math.round(box.height)}`);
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
          // The home page on a phone or tablet has no header row (approved draft, 2 Dec 2026):
          // sign-in, the account and the Menu live in the last bottom tab, like Airbnb's Profile tab.
          // The search page in the Explore look (3 Dec 2026) is the same on a phone or tablet:
          // no header row, the account lives in the last bottom tab.
          const phoneHome =
            (Boolean(document.querySelector("[data-ke='home-discovery-surface']")) && window.innerWidth < 900) ||
            (Boolean(document.querySelector("[data-ke='search-page']")) &&
              window.matchMedia("(max-width: 1023px), (hover: none), (pointer: coarse)").matches);
          const menuButton = document.querySelector(website ? "header [data-menu='account-pill']" : "header [data-ke='desk-menu-button']");
          if (phoneHome) {
            const accountTab = bar ? bar.querySelector("[data-nav='profile'], [data-nav='me'], [data-nav='menu']") : null;
            if (!shown(accountTab)) notes.push("home account tab missing");
          } else {
            const signIn = document.querySelector("header [data-ke='header-login'], header [data-ke='header-avatar']");
            if (!website && !shown(signIn)) notes.push("header sign-in missing");
            // Item 1: a top-right Menu button on every desk and width, opening /menu.
            if (!shown(menuButton)) notes.push("header menu button missing");
            else {
              const box = menuButton.getBoundingClientRect();
              if (box.right < window.innerWidth - 120 || box.top > 120) notes.push(`menu button not top right ${Math.round(box.right)}`);
              if (box.width < 43.5 || box.height < 43.5) notes.push(`menu button small ${Math.round(box.width)}x${Math.round(box.height)}`);
              if (!/\/menu(?:$|\?)/.test(menuButton.getAttribute("href") || "")) notes.push("menu button href");
            }
          }
          const overlaps = (a, b) => {
            if (!shown(a) || !shown(b)) return false;
            const x = a.getBoundingClientRect();
            const y = b.getBoundingClientRect();
            return x.left < y.right - 1 && y.left < x.right - 1 && x.top < y.bottom - 1 && y.top < x.bottom - 1;
          };
          const headerBell = [...document.querySelectorAll("header [data-ke='notification-bell']")].find(shown);
          const headerAvatar = document.querySelector("header [data-ke='header-avatar']");
          if (overlaps(headerBell, headerAvatar)) notes.push("avatar covers bell");
          if (overlaps(headerAvatar, menuButton) || overlaps(headerBell, menuButton)) notes.push("menu button overlap");
          if (path === "/menu" || path === "/help" || path === "/claim") {
            const main = document.querySelector("main");
            const mainBox = main ? main.getBoundingClientRect() : null;
            if (mainBox && mainBox.width < window.innerWidth - 80) notes.push(`narrow ${Math.round(mainBox.width)}`);
          }
          if (!login && bar) {
            const box = bar.getBoundingClientRect();
            // On the website the tabs are links in the top header, so there is nothing to pin to the bottom.
            if (!website && box.bottom < window.innerHeight - 8) notes.push(`tab not pinned ${Math.round(box.bottom)}`);
          }
          const marketing = document.querySelector(".ke-home-web");
          if (marketing && getComputedStyle(marketing).display !== "none") notes.push("marketing home visible");
          // The website's lower half (video, sign-up chooser, footer) shows on the website
          // only; phones, tablets and the apps never get it (Kyle, 3 Dec 2026).
          const lower = document.querySelector("[data-ke='home-web-bottom']");
          const footer = document.querySelector("footer.ke-site-footer[data-web-footer]");
          const lowerShown = Boolean(lower) && getComputedStyle(lower).display !== "none";
          const footerShown = Boolean(footer) && getComputedStyle(footer).display !== "none" && footer.getBoundingClientRect().height > 40;
          if (path === "/") {
            if (website && !lowerShown) notes.push("website home: lower half missing");
            if (!website && lowerShown) notes.push("website lower half on a phone or tablet");
          }
          if (path === "/" || path === "/help" || path === "/claim") {
            if (website && !footerShown) notes.push("website footer missing");
            if (!website && footerShown) notes.push("website footer on a phone or tablet");
          }
          const anyFooter = document.querySelector("footer.ke-site-footer");
          if (anyFooter && !anyFooter.hasAttribute("data-web-footer") && getComputedStyle(anyFooter).display !== "none") notes.push("footer on a desk page");
          return notes;
        });
        for (const note of found) problems.push(`${label} ${note}`);
      } catch (err) {
        problems.push(`${label} ${err instanceof Error ? err.message.split("\n")[0] : String(err)}`);
      }
    }
  }
  await context.close();
  return problems;
}
