import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { isRtl, LANGUAGES } from "../src/lib/languages.ts";
import { hreflangLinks } from "../src/lib/locale-path.ts";
import {
  GEO_FRENCH_REGIONS,
  decideVisitorLocale,
  localeChoiceSetCookie,
  localeRedirectHeaders,
  localeRedirectTarget,
  readLocaleCookie,
} from "../src/lib/locale-geo.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const document = {
  method: "GET",
  accept: "text/html",
  secFetchDest: "document",
};

test("Quebec defaults to French and a non-QC province stays English", () => {
  assert.equal(decideVisitorLocale({ country: "CA", region: "QC" }).locale, "fr");
  assert.equal(decideVisitorLocale({ country: "CA", region: "QC" }).source, "geo");
  assert.equal(decideVisitorLocale({ country: "ca", region: "qc" }).locale, "fr");
  assert.equal(decideVisitorLocale({ country: "CA", region: "CA-QC" }).locale, "fr");
  assert.equal(decideVisitorLocale({ country: "CA", region: "Quebec" }).locale, "fr");
  assert.equal(decideVisitorLocale({ country: "CA", region: "ON" }).locale, "en");
  assert.equal(decideVisitorLocale({ country: "CA", region: "BC" }).locale, "en");
  assert.equal(decideVisitorLocale({ country: "CA", region: "MB" }).locale, "en");
  assert.equal(decideVisitorLocale({ country: "US", region: "CA" }).locale, "en");
  assert.equal(decideVisitorLocale({ country: "US", region: "NY" }).locale, "en");
  assert.equal(decideVisitorLocale({}).locale, "en");
  assert.equal(decideVisitorLocale({ country: "CA" }).locale, "en");
});

test("only English or French can be the automatic default", () => {
  assert.equal(
    decideVisitorLocale({ country: "CA", region: "ON", acceptLanguage: "fr-CA,fr;q=0.9,en;q=0.8" }).locale,
    "en",
  );
  assert.equal(
    decideVisitorLocale({ country: "CA", region: "QC", acceptLanguage: "en-US,en;q=0.9" }).locale,
    "fr",
  );
  assert.equal(decideVisitorLocale({ country: "US", region: "WA", acceptLanguage: "fr" }).locale, "en");
  assert.equal(
    decideVisitorLocale({ country: "CA", region: "ON", acceptLanguage: "zh-CN,zh;q=0.9,en;q=0.2" }).locale,
    "en",
  );
  assert.equal(
    decideVisitorLocale({ country: "CA", region: "NB", acceptLanguage: "fr-CA,fr;q=0.9,en;q=0.4" }).locale,
    "fr",
  );
  assert.equal(
    decideVisitorLocale({ country: "CA", region: "NB", acceptLanguage: "en-CA,en;q=0.9,fr;q=0.3" }).locale,
    "en",
  );
  assert.equal(
    decideVisitorLocale({ country: "CA", region: "NB", acceptLanguage: "zh-CN,zh;q=0.9" }).locale,
    "en",
  );
  assert.equal(decideVisitorLocale({ country: "CA", region: "NB" }).locale, "en");
  assert.match(src("src/lib/locale-choice.server.ts"), /headers\.get\(["']accept-language["']\)/i);
});

test("a saved preference overrides location", () => {
  const cookieEn = decideVisitorLocale({ country: "CA", region: "QC", cookie: "en" });
  assert.equal(cookieEn.locale, "en");
  assert.equal(cookieEn.explicit, true);
  assert.equal(cookieEn.source, "cookie");

  const profileFr = decideVisitorLocale({
    country: "CA",
    region: "ON",
    cookie: "en",
    profileChosen: true,
    profileLocale: "fr",
  });
  assert.equal(profileFr.locale, "fr");
  assert.equal(profileFr.source, "profile");

  const profileEn = decideVisitorLocale({
    country: "CA",
    region: "QC",
    profileChosen: true,
    profileLocale: "en",
  });
  assert.equal(profileEn.locale, "en");
  assert.equal(profileEn.source, "profile");

  // The column default is en. That is not a saved choice, so Quebec still gets French.
  assert.equal(
    decideVisitorLocale({ country: "CA", region: "QC", profileChosen: false, profileLocale: "en" }).locale,
    "fr",
  );
});

test("a manual switch sticks in the cookie and is not replaced by location", () => {
  const fr = localeChoiceSetCookie("fr", true);
  assert.match(fr, /^kidease-locale=fr;/);
  assert.match(fr, /Path=\//);
  assert.match(fr, /Max-Age=31536000/);
  assert.match(fr, /SameSite=Lax/);
  assert.match(fr, /Secure/);
  assert.doesNotMatch(fr, /HttpOnly/i);
  assert.equal(readLocaleCookie(fr), "fr");

  const stuck = decideVisitorLocale({
    cookie: readLocaleCookie(fr),
    country: "CA",
    region: "BC",
    acceptLanguage: "en-CA",
  });
  assert.equal(stuck.locale, "fr");
  assert.equal(stuck.explicit, true);

  const en = localeChoiceSetCookie("en", false);
  assert.equal(readLocaleCookie(en), "en");
  assert.equal(
    decideVisitorLocale({ cookie: readLocaleCookie(en), country: "CA", region: "QC" }).locale,
    "en",
  );
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/", cookie: "en", country: "CA", region: "QC" }),
    null,
  );
  assert.match(src("src/components/language-select.tsx"), /writeLocaleChoiceCookie\(next\)/);
  assert.match(src("src/components/language-select.tsx"), /saveMyLocale\(\{ data: \{ locale: next \} \}\)/);
  assert.match(src("src/lib/server/account-prefs.ts"), /locale_chosen/);
  assert.match(src("migrations/0079_profile_locale_choice.sql"), /locale_chosen/);
});

test("English by default, French automatically in Québec, and a saved choice beats location", () => {
  // Kyle, 30 Nov 2026 (9:21 PM): no saved choice + Québec → French; elsewhere → English.
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", country: "CA", region: "QC" }), "/fr");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/privacy", country: "CA", region: "QC" }), "/fr/privacy");
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/search", search: "?q=Montreal", country: "CA", region: "QC" }),
    "/fr/search?q=Montreal",
  );
  for (const region of ["ON", "MB", "NB", "BC"]) {
    assert.equal(localeRedirectTarget({ ...document, pathname: "/", country: "CA", region }), null, region);
    // A browser language alone never moves a visitor outside Québec.
    assert.equal(
      localeRedirectTarget({ ...document, pathname: "/", country: "CA", region, acceptLanguage: "fr-CA,fr;q=0.9", preferredLocale: "fr" }),
      null,
      `${region} browser French`,
    );
  }
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", preferredLocale: "fr" }), null);
  // A saved choice always beats location, both ways.
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", cookie: "en", country: "CA", region: "QC" }), null);
  assert.equal(localeRedirectTarget({ ...document, pathname: "/", cookie: "fr", country: "CA", region: "MB" }), "/fr");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/privacy", cookie: "fr", country: "CA", region: "MB" }), "/fr/privacy");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/fr", country: "CA", region: "QC" }), null);
  assert.equal(localeRedirectTarget({ ...document, pathname: "/fr", country: "CA", region: "ON" }), null);
  assert.equal(localeRedirectTarget({ ...document, pathname: "/parent", country: "CA", region: "QC" }), null);

  const googlebot = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/", country: "CA", region: "QC", userAgent: googlebot }),
    null,
  );
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/fr", country: "US", region: "CA", userAgent: googlebot }),
    null,
  );

  const hop = localeRedirectTarget({ ...document, pathname: "/", country: "CA", region: "QC" });
  assert.equal(localeRedirectTarget({ ...document, pathname: hop, country: "CA", region: "QC" }), null);
  // The first paint on an English URL is English outside Québec when nobody chose French.
  const server = src("src/lib/locale-choice.server.ts");
  assert.match(server, /!decision\.explicit && decision\.locale === "fr" && !visitorInQuebec\(shared\)/);
  assert.match(server, /locale: "en", source: "default"/);
  assert.doesNotMatch(src("src/components/fr-ca-boot.tsx"), /window\.location\.replace/);
  const headers = localeRedirectHeaders("/fr");
  assert.equal(headers.Location, "/fr");
  assert.match(headers["Cache-Control"], /no-store/);

  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/fr/privacy", cookie: "en", country: "CA", region: "QC" }),
    null,
  );
  assert.equal(
    localeRedirectTarget({
      ...document,
      pathname: "/fr/privacy",
      search: "?lang=en",
      cookie: "en",
      country: "CA",
      region: "QC",
    }),
    "/privacy?lang=en",
  );
  assert.equal(
    localeRedirectTarget({
      ...document,
      pathname: "/privacy",
      country: "US",
      region: "NY",
      profileChosen: true,
      profileLocale: "fr",
    }),
    "/fr/privacy",
  );
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/", country: "CA", region: "QC", profileUnreadable: true }),
    null,
  );
});

test("an explicit lang param beats the saved locale and /fr/parent stays put", () => {
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/login", search: "?lang=en", cookie: "fr" }),
    null,
  );
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/fr/login", search: "?lang=en", cookie: "fr" }),
    "/login?lang=en",
  );
  assert.equal(localeRedirectTarget({ ...document, pathname: "/login", cookie: "fr" }), "/fr/login");
  assert.equal(localeRedirectTarget({ ...document, pathname: "/fr/parent", cookie: "en" }), null);
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/fr/parent", search: "?lang=en", cookie: "fr" }),
    null,
  );
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/fr/inbox", search: "?lang=en", cookie: "en" }),
    null,
  );
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/search", search: "?spoken=fr", country: "CA", region: "ON" }),
    null,
  );
  assert.equal(
    localeRedirectTarget({ ...document, pathname: "/search", search: "?lang=fr", country: "CA", region: "ON" }),
    "/fr/search?lang=fr",
  );
  assert.equal(decideVisitorLocale({ cookie: "fr", queryLocale: "en" }).locale, "en");
  assert.equal(decideVisitorLocale({ cookie: "fr", queryLocale: "en" }).source, "query");
  assert.match(src("src/lib/locale-choice.server.ts"), /localeRedirectTarget/);
  assert.match(src("src/routes/__root.tsx"), /visitorLocale\.redirectTo/);
  assert.doesNotMatch(src("src/routes/__root.tsx"), /\/fr\/parent/);
  assert.match(src("src/lib/use-copy.ts"), /localeFromSearch/);
  assert.match(src("src/routes/login.tsx"), /lang/);
});

test("New Brunswick is an English or French choice, not a forced French default", () => {
  assert.deepEqual([...GEO_FRENCH_REGIONS], ["QC"]);
  assert.equal(decideVisitorLocale({ country: "CA", region: "NB" }).locale, "en");
  assert.equal(decideVisitorLocale({ country: "CA", region: "NB", frenchRegions: ["QC", "NB"] }).locale, "fr");
  assert.equal(
    decideVisitorLocale({ cookie: "en", country: "CA", region: "NB", acceptLanguage: "fr-CA,fr;q=0.9" }).locale,
    "en",
  );
  assert.equal(
    decideVisitorLocale({ cookie: "zh", country: "CA", region: "QC", acceptLanguage: "en" }).locale,
    "zh",
  );
});

test("the language menu is labelled in each language's own name", () => {
  const native = Object.fromEntries(LANGUAGES.map((lang) => [lang.code, lang.native]));
  assert.equal(native.en, "English");
  assert.equal(native.fr, "Français");
  assert.equal(native.zh, "普通话/中文(简体)");
  assert.equal(native.yue, "粵語/中文(繁體)");
  assert.equal(native.pa, "ਪੰਜਾਬੀ");
  assert.equal(native.es, "Español");
  assert.equal(native.ar, "العربية");
  assert.equal(native.tl, "Tagalog");
  assert.equal(native.it, "Italiano");
  assert.equal(native.de, "Deutsch");
  assert.equal(isRtl("ar"), true);
  assert.equal(isRtl("en"), false);
  assert.match(src("src/components/language-select.tsx"), /lang\.native/);
  assert.match(src("src/components/language-select.tsx"), /lock: true/);
});

test("hreflang stays en, fr, and x-default, and the switcher stays on the page", () => {
  const home = hreflangLinks("/");
  assert.deepEqual(
    home.map((link) => link.hrefLang),
    ["en", "fr", "x-default"],
  );
  assert.equal(home.find((link) => link.hrefLang === "x-default")?.href, "https://www.kidease.ca/");
  assert.match(src("src/components/site-footer.tsx"), /<LanguageSelect/);
  assert.match(src("src/components/nav-drawer.tsx"), /<LanguageSelect/);
  assert.match(src("src/start.ts"), /localeDocumentDecision/);
  assert.match(src("docs/i18n.md"), /x-vercel-ip-country/);
  assert.match(src("docs/i18n.md"), /catalogue \/ user-provided copy stay English/);
});
