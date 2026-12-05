/**
 * Official-languages URL scheme (Canada).
 *
 * English stays unprefixed (`/privacy`). French uses `/fr` + the same path
 * (`/fr/privacy`). The Zustand locale store and `copy.ts` still drive UI
 * chrome — these helpers only map the public marketing / legal surfaces that
 * need a real HTTP URL for hreflang and the sitemap.
 *
 * Catalogue listing bodies stay English for v1 (user-generated / registry
 * text). Listing and city-hub documents still have a French URL so the
 * language toggle, hreflang, and Quebec city pages resolve. Signed-in desks
 * with a French URL are `/fr/parent`, `/fr/inbox`, `/fr/account`, `/fr/menu`,
 * `/fr/provider`, `/fr/support`, and `/fr/admin`. Nested French URLs exist for parent and
 * inbox only. `/login` has a `/fr/login`
 * counterpart. Forgot-password, reset-password, and verify-2fa have `/fr`
 * twins too. Quebec geo opens those three only when FEATURE_FR_AUTH_QC is on.
 */

export const DEFAULT_LOCALE = "en" as const;
export const FR_PREFIX = "/fr";

/** Public pages that have a shipped French URL counterpart. */
export const LOCALE_PAIRED_PATHS = [
  "/",
  "/search",
  "/explore",
  "/help",
  "/help/articles",
  "/report",
  "/contact",
  "/privacy",
  "/terms",
  "/cookies",
  "/about",
  "/badges",
  "/donate",
  "/faq",
  "/blog",
  "/how-it-works",
  "/get-app",
  "/benefits",
  "/login",
  "/jobs",
  "/jobs/post",
  "/start-a-daycare",
  "/need-care-fast",
  "/calculator",
  "/dashboard",
  "/waitlist",
  "/vacancy-index",
  "/claim",
  "/plans",
  "/compare",
  "/cities",
  "/verify",
  "/daycare-requirements",
  "/tour-checklist",
  "/team",
  "/unsubscribe",
  "/delete-account",
  "/status",
  "/trust-safety",
  "/for-you",
  "/signup",
  "/for-daycares",
  "/daycares",
  "/meet-the-team",
  "/childcare-benefits-program",
  "/background-checks",
  "/background-checks/bc",
  "/background-checks/ab",
  "/background-checks/sk",
  "/background-checks/mb",
  "/background-checks/on",
  "/background-checks/qc",
  "/background-checks/nb",
  "/background-checks/ns",
  "/background-checks/pe",
  "/background-checks/nl",
  "/background-checks/yt",
  "/background-checks/nt",
  "/background-checks/nu",
  "/guides",
  "/guides/bc",
  "/guides/ab",
  "/guides/sk",
  "/guides/mb",
  "/guides/on",
  "/guides/qc",
  "/guides/nb",
  "/guides/ns",
  "/guides/pe",
  "/guides/nl",
  "/guides/yt",
  "/guides/nt",
  "/guides/nu",
  "/daycare-api",
] as const;

/** Auth desks with a French URL. Noindex, so they stay out of the sitemap. */
export const AUTH_FR_PATHS = ["/forgot-password", "/reset-password", "/verify-2fa"] as const;

export function isAuthFrPath(pathname: string | null | undefined): boolean {
  const bare = stripLocalePrefix(pathname);
  return (AUTH_FR_PATHS as readonly string[]).includes(bare);
}

export type LocalePairedPath = (typeof LOCALE_PAIRED_PATHS)[number];

/** Redirect-only pairs — exist so `/fr/explore` is not a 404, omitted from sitemap. `/signup` is a real page. */
export const LOCALE_REDIRECT_PATHS = [
  "/explore",
  "/for-daycares",
  "/daycares",
  "/meet-the-team",
  "/childcare-benefits-program",
  "/dashboard",
  "/waitlist",
] as const;

const PAIRED = new Set<string>(LOCALE_PAIRED_PATHS);
const REDIRECT = new Set<string>(LOCALE_REDIRECT_PATHS);

function dropTrailingSlashes(path: string): string {
  if (path.length > 1 && path.endsWith("/")) return path.replace(/\/+$/, "") || "/";
  return path || "/";
}

export function normalizePathname(pathname: string | null | undefined): string {
  const raw = String(pathname ?? "/").split("?")[0] || "/";
  return dropTrailingSlashes(raw);
}

export function isFrPath(pathname: string | null | undefined): boolean {
  const path = normalizePathname(pathname);
  return path === FR_PREFIX || path.startsWith(`${FR_PREFIX}/`);
}

/**
 * French web addresses for the main public pages (3 Dec 2026). The router keeps its
 * English-named French routes (`/fr/search`); the address people see, share and that
 * search engines index is the French one (`/fr/recherche`). The router rewrites one to
 * the other (src/router.tsx) and the server sends a 301 from the old address
 * (src/server.ts). Listing and city addresses are unchanged.
 */
export const FRENCH_PUBLIC_SLUGS: Readonly<Record<string, string>> = {
  "/search": "/recherche",
  "/claim": "/revendiquer",
  "/help": "/aide",
  "/about": "/a-propos",
  "/compare": "/comparer",
  "/get-app": "/application",
};

const FRENCH_PUBLIC_BY_SLUG: Readonly<Record<string, string>> = Object.fromEntries(
  Object.entries(FRENCH_PUBLIC_SLUGS).map(([en, fr]) => [fr, en]),
);

function swapFirstSegment(path: string, table: Readonly<Record<string, string>>): string | null {
  const cut = ["?", "#"].map((mark) => path.indexOf(mark)).filter((n) => n >= 0).sort((a, b) => a - b)[0] ?? path.length;
  const bare = path.slice(0, cut);
  const rest = path.slice(cut);
  if (!bare.startsWith(`${FR_PREFIX}/`)) return null;
  const tail = bare.slice(FR_PREFIX.length);
  const match = /^\/[^/]+/.exec(tail);
  if (!match) return null;
  const swapped = table[match[0]];
  if (!swapped) return null;
  return `${FR_PREFIX}${swapped}${tail.slice(match[0].length)}${rest}`;
}

/** `/fr/search?x=1` → `/fr/recherche?x=1`. Any other path comes back unchanged. */
export function publicFrenchPath(path: string): string {
  return swapFirstSegment(path, FRENCH_PUBLIC_SLUGS) ?? path;
}

/** `/fr/recherche` → `/fr/search` (the route the router knows). Other paths unchanged. */
export function routeFrenchPath(path: string): string {
  return swapFirstSegment(path, FRENCH_PUBLIC_BY_SLUG) ?? path;
}

/** The French address to send an old `/fr/search`-style request to, or null. */
export function frenchSlugRedirect(pathname: string): string | null {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  if (clean === `${FR_PREFIX}/for-daycares`) return `${FR_PREFIX}${FRENCH_PUBLIC_SLUGS["/claim"]}`;
  const swapped = swapFirstSegment(clean, FRENCH_PUBLIC_SLUGS);
  return swapped && swapped !== clean ? swapped : null;
}

export function stripLocalePrefix(pathname: string | null | undefined): string {
  const path = normalizePathname(pathname);
  if (path === FR_PREFIX) return "/";
  if (path.startsWith(`${FR_PREFIX}/`)) {
    const rest = dropTrailingSlashes(routeFrenchPath(path).slice(FR_PREFIX.length));
    return rest.startsWith("/") ? rest : `/${rest}`;
  }
  return path;
}

export function pathLocale(pathname: string | null | undefined): "en" | "fr" {
  return isFrPath(pathname) ? "fr" : "en";
}

export function documentLangFromPath(pathname: string | null | undefined): string {
  return isFrPath(pathname) ? "fr-CA" : "en";
}

/** `/milieux-familiaux` and `/milieux-familiaux/:id` have French URLs. Not in the sitemap while unpublished. */
export function isQcHomePath(pathname: string | null | undefined): boolean {
  const bare = stripLocalePrefix(pathname);
  return bare === "/milieux-familiaux" || /^\/milieux-familiaux\/[^/]+$/.test(bare);
}

/** `/welcome/:code` family invite links. The code is the referral alphabet. */
export function isFamilyWelcomePath(pathname: string | null | undefined): boolean {
  const bare = stripLocalePrefix(pathname);
  return /^\/welcome\/[a-hjkmnp-z2-9]{8}$/.test(bare);
}

/** `/blog` and `/blog/:slug` have French URLs. */
export function isBlogDocumentPath(pathname: string | null | undefined): boolean {
  const bare = stripLocalePrefix(pathname);
  return bare === "/blog" || /^\/blog\/[a-z0-9]+(?:-[a-z0-9]+)*$/.test(bare);
}

export function isPairedPath(pathname: string | null | undefined): boolean {
  return (
    PAIRED.has(stripLocalePrefix(pathname)) ||
    isAuthFrPath(pathname) ||
    isCatalogueDocumentPath(pathname) ||
    isBlogDocumentPath(pathname) ||
    isQcHomePath(pathname) ||
    isFamilyWelcomePath(pathname)
  );
}

/** `/daycare/:slug`, `/daycare/city/:slug`, and `/daycare/:city/:age`. */
export function isCatalogueDocumentPath(pathname: string | null | undefined): boolean {
  const bare = stripLocalePrefix(pathname);
  const listing = bare.match(/^\/daycare\/([^/]+)$/);
  if (listing && listing[1] !== "city") return true;
  if (/^\/daycare\/city\/[^/]+$/.test(bare)) return true;
  return /^\/daycare\/[^/]+\/(infant|toddler|preschool)$/.test(bare);
}

export function frenchPath(enPath: string): string {
  const bare = stripLocalePrefix(enPath);
  return bare === "/" ? FR_PREFIX : `${FR_PREFIX}${bare}`;
}

export function englishPath(pathname: string): string {
  return stripLocalePrefix(pathname);
}

/** Signed-in desks that have a real `/fr` URL. Nested paths exist for parent and inbox only. */
export const FRENCH_DESK_PREFIXES = ["/parent", "/inbox", "/account", "/menu", "/provider", "/support", "/admin", "/notifications"] as const;

const FRENCH_DESK_NESTED = new Set<string>(["/parent", "/inbox"]);

/** Parent, inbox, account, menu, provider, and support have French URLs. */
export function isFrenchDeskPath(pathname: string | null | undefined): boolean {
  const bare = stripLocalePrefix(pathname);
  if (["/provider/leads", "/provider/subsidy", "/provider/inspection-sync"].includes(bare)) return true;
  if ((FRENCH_DESK_PREFIXES as readonly string[]).includes(bare)) return true;
  for (const prefix of FRENCH_DESK_NESTED) {
    if (bare.startsWith(`${prefix}/`)) return true;
  }
  return false;
}

/** Government desk pages that ship a `/fr/gov…` twin (src/routes/fr.gov*.tsx). */
export const FRENCH_GOV_LEAVES = [
  "", "analytics", "audit", "broadcasts", "centres", "complaints", "compliance", "data", "demand", "expiries",
  "exports", "fee-caps", "funding", "incidents", "login", "map", "ratios", "reports", "screening", "settings", "vacancies",
] as const;

/**
 * `/gov` or `/gov/<leaf>` → `/fr/gov…` when that French page exists. Anything else
 * (already French, unknown leaf, not a gov path) comes back unchanged. Query/hash kept.
 */
export function frenchGovPath(path: string): string {
  const cut = ["?", "#"].map((mark) => path.indexOf(mark)).filter((n) => n >= 0).sort((a, b) => a - b)[0] ?? path.length;
  const bare = dropTrailingSlashes(path.slice(0, cut));
  const rest = path.slice(cut);
  const m = bare.match(/^\/gov(?:\/([a-z-]+))?$/);
  if (!m) return path;
  const leaf = m[1] ?? "";
  if (!(FRENCH_GOV_LEAVES as readonly string[]).includes(leaf)) return path;
  return `${FR_PREFIX}${bare}${rest}`;
}

/** Where the email-code page lives for a sign-in in this language. */
export function verify2faPagePath(locale: string | null | undefined, dest?: string | null): "/verify-2fa" | "/fr/verify-2fa" {
  return locale === "fr" || isFrPath(dest) ? "/fr/verify-2fa" : "/verify-2fa";
}

/**
 * A post-sign-in destination in the sign-in's language: `/gov` → `/fr/gov`,
 * `/parent` → `/fr/parent`, etc. Admin has no French desk and stays English.
 */
export function localizeAuthDest(dest: string, locale: string | null | undefined): string {
  if (locale !== "fr" || isFrPath(dest)) return dest;
  if (/^\/admin(?:[-/_?#]|$)/.test(dest)) return dest;
  const gov = frenchGovPath(dest);
  if (gov !== dest) return gov;
  return localePath(dest, "fr");
}

/** Prefix a paired English path when the UI locale is French. `/search` ↔ `/fr/search`. Query and hash stay on the path. */
export function localePath(enPath: string, locale: string): string {
  const bareInput = enPath.startsWith("/") ? enPath : `/${enPath}`;
  const cut = ["?", "#"].map((mark) => bareInput.indexOf(mark)).filter((n) => n >= 0).sort((a, b) => a - b)[0] ?? bareInput.length;
  const bare = bareInput.slice(0, cut);
  const rest = bareInput.slice(cut);
  if (bare === "/explore") return (locale === "fr" ? frenchPath("/search") : "/search") + rest;
  if (
    locale === "fr" &&
    (PAIRED.has(bare) || isAuthFrPath(bare) || isCatalogueDocumentPath(bare) || isBlogDocumentPath(bare) || isQcHomePath(bare) || isFrenchDeskPath(bare) || isFamilyWelcomePath(bare))
  ) {
    return frenchPath(bare) + rest;
  }
  return bare + rest;
}

export function sitemapFrenchPaths(enPaths: readonly string[] = LOCALE_PAIRED_PATHS): string[] {
  const out: string[] = [];
  const seen = new Set<string>();
  for (const path of enPaths) {
    const bare = stripLocalePrefix(path);
    if (!PAIRED.has(bare) || REDIRECT.has(bare)) continue;
    const fr = frenchPath(bare);
    if (seen.has(fr)) continue;
    seen.add(fr);
    out.push(fr);
  }
  return out;
}

/** Plans stay out of the sitemap while subscriptions are off. */
export const SITEMAP_FR_PATHS = sitemapFrenchPaths().filter((path) => path !== "/fr/plans");

const DESK_OR_AUTH_PREFIXES = [
  "/parent",
  "/provider",
  "/admin",
  "/support",
  "/account",
  "/inbox",
  "/menu",
  "/sign",
  "/pay",
  "/checkin",
  "/book",
  "/video",
];

function isStickyAppPath(bare: string): boolean {
  return DESK_OR_AUTH_PREFIXES.some((prefix) => bare === prefix || bare.startsWith(`${prefix}/`));
}

/**
 * Where the language toggle should navigate. `null` = stay on this URL and
 * only change the store (Explore, desks, listings, unpaired marketing).
 */
export function localeSwitchPath(pathname: string, nextLocale: string): string | null {
  const current = normalizePathname(pathname);
  const bare = stripLocalePrefix(current);

  if (isFrenchDeskPath(bare)) {
    if (nextLocale === "fr") {
      const next = frenchPath(bare);
      return next === current ? null : next;
    }
    if (isFrPath(current)) return bare;
    return null;
  }

  if (isStickyAppPath(bare)) {
    if (isFrPath(current) && (nextLocale === "en" || nextLocale !== "fr")) return bare;
    return null;
  }

  if (!isPairedPath(bare)) {
    if (isFrPath(current) && nextLocale !== "fr") return bare;
    return null;
  }

  if (nextLocale === "fr") {
    const next = frenchPath(bare);
    return next === current ? null : next;
  }

  if (isFrPath(current)) return bare;
  return null;
}

/** English is served at the unprefixed URL: /en and /en/... redirect there. */
export function englishAliasPath(pathname: string): string | null {
  if (pathname === "/en") return "/";
  if (!pathname.startsWith("/en/")) return null;
  return `/${pathname.slice(4).replace(/^\/+/, "")}`;
}

/** Language switch URL, including the current query. Null when this page has no twin. */
export function localeSwitchHref(pathname: string, search: string, nextLocale: string): string | null {
  const dest = localeSwitchPath(pathname, nextLocale);
  if (!dest) return null;
  const query = search && search !== "?" ? (search.startsWith("?") ? search : `?${search}`) : "";
  const href = `${dest}${query}`;
  const here = `${normalizePathname(pathname)}${query}`;
  return href === here ? null : href;
}

export function hreflangLinks(
  pathname: string,
  origin = "https://www.kidease.ca",
): Array<{ rel: "alternate"; hrefLang: string; href: string }> {
  const bare = stripLocalePrefix(pathname);
  const agePage = /^\/daycare\/[^/]+\/(infant|toddler|preschool)$/.test(bare);
  if (!agePage && (!isPairedPath(bare) || REDIRECT.has(bare))) return [];
  const en = absoluteUrl(bare, origin);
  const fr = absoluteUrl(frenchPath(bare), origin);
  return [
    { rel: "alternate", hrefLang: "en", href: en },
    { rel: "alternate", hrefLang: "fr", href: fr },
    { rel: "alternate", hrefLang: "x-default", href: en },
  ];
}

export function absoluteUrl(path: string, origin = "https://www.kidease.ca"): string {
  const clean = publicFrenchPath(path.startsWith("/") ? path : `/${path}`);
  if (clean === "/") return `${origin}/`;
  return `${origin}${clean}`;
}
