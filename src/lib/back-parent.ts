import { authBackFallback } from "./auth/auth-back.ts";
import type { CopyKey } from "./copy-en.ts";
import { frenchGovPath, localePath, pathLocale, publicFrenchPath, stripLocalePrefix } from "./locale-path.ts";

export const BACK_ROOTS = ["/", "/search", "/inbox", "/admin", "/gov", "/dashboard", "/in", "/kiosk"] as const;

export const BACK_REDIRECTS = [
  "/childcare-benefits-program", "/daycares", "/daycares/$city",
  "/daycares/$city/$age", "/explore", "/for-daycares", "/gov/map", "/listing/$slug",
  "/meet-the-team", "/open-spots", "/parent/absence", "/pricing",
  "/provider/subscription", "/staff",
] as const;

const redirects = BACK_REDIRECTS.map((path) => new RegExp(`^${path.replace(/\$\w+/g, "[^/]+")}$`));
const roots = new Set<string>(BACK_ROOTS);
const parentTabs = new Set(["explore", "saved", "enrolled"]);

export function logicalBackParent({
  pathname,
  search = {},
  locale = pathLocale(pathname),
  city,
  province,
  website = false,
}: {
  pathname: string;
  search?: Record<string, unknown>;
  locale?: string;
  city?: string;
  province?: string;
  website?: boolean;
}): { href: string; labelKey: CopyKey } | null {
  const path = stripLocalePrefix(pathname);
  const target = (href: string, labelKey: CopyKey) => ({
    href: publicFrenchPath(localePath(locale === "fr" ? frenchGovPath(href) : href, locale)),
    labelKey,
  });
  const family = () => target("/parent", "familyDeskTitle");
  const today = () => target("/provider?desk=today", "todayHome");
  const payments = () => target("/parent?tab=payments", "earningsPayments");
  const searchFor = (query: string, label: CopyKey) =>
    target(query ? `/search?${new URLSearchParams({ q: query })}` : "/search", label);

  if (path === "/experiments" || roots.has(path) || redirects.some((pattern) => pattern.test(path))) return null;
  if (path === "/parent") return !search.tab || parentTabs.has(String(search.tab)) ? null : family();
  if (path === "/provider") return !search.desk || search.desk === "today" ? null : today();
  if (path === "/menu") {
    if (search.screen === "earnings" && search.view) return target("/menu?screen=earnings", "earningsTitle");
    return search.screen || search.section ? target("/menu", "navMenu") : null;
  }
  if (path === "/account") {
    if (parentTabs.has(String(search.tab))) return null;
    return search.section && search.section !== "profile"
      ? target("/account", "account")
      : target("/menu", "navMenu");
  }

  const listing = /^\/daycare\/([^/]+)$/.exec(path);
  if (listing) return searchFor([city, province].filter(Boolean).join(", "), "backSearchResults");
  const cityPage = /^\/daycare\/(?:city\/([^/]+)|([^/]+)\/[^/]+)$/.exec(path);
  if (cityPage) return searchFor(city || (cityPage[1] ?? cityPage[2]).replace(/-/g, " "), "search");
  const booking = /^\/book\/([^/]+)$/.exec(path);
  if (booking) return target(`/daycare/${booking[1]}`, "viewListing");
  if (/^\/(pay(?:\/|$|-)|invoices(?:\/|$))/.test(path)) return payments();
  if (/^\/(forgot-password|reset-password|verify-2fa|signup|parent\/signup)$/.test(path)) return target(search.from === "gov" ? "/gov/login" : "/login", "signIn");
  if (path === "/login") {
    const href = authBackFallback({ next: typeof search.next === "string" ? search.next : null, locale: locale === "fr" ? "fr" : "en" });
    if (stripLocalePrefix(href) !== "/") {
      const nextPath = stripLocalePrefix(href);
      return { href: publicFrenchPath(href), labelKey: nextPath.startsWith("/daycare/") ? "viewListing" : nextPath === "/search" ? "backSearchResults" : "back" };
    }
  }
  if (path === "/login" || path === "/gov/login" || path === "/logout") return target("/", "navHome");
  if (path.startsWith("/inbox/") || /^\/(call|video)\//.test(path)) return target("/inbox", "inbox");
  if (path.startsWith("/parent/") || /^\/(family-|checkin\/|sign\/|offer\/|spots\/)/.test(path)) return family();
  if (/^\/(provider\/|centre-|preview\/|daycare-api$|jobs\/post$)/.test(path)) return today();
  if (path === "/admin-support") return target("/support", "support");
  if (path.startsWith("/admin")) return target("/admin", "deskAdmin");
  if (path.startsWith("/gov")) return target("/gov", "backGovernmentDesk");
  if (path.startsWith("/blog/")) return target("/blog", "backBlog");
  if (path.startsWith("/guides/")) return target("/guides", "menuGuides");
  if (path.startsWith("/help/") || path === "/support") return target("/help", "navHelp");
  if (path.startsWith("/support/")) return target("/support", "support");
  if (path.startsWith("/in/")) return target("/in", "todayHome");
  if (path === "/compare") return searchFor("", "backSearchResults");
  return website ? target("/", "back") : target("/menu", "navMenu");
}
