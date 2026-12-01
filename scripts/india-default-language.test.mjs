import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire, register } from "node:module";
import { test } from "node:test";
import vm from "node:vm";
import { createElement, Fragment, cloneElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ts from "typescript";
import { isShippedLocale, LANGUAGES, PENDING_LOCALES, SHIPPED_LOCALES } from "../src/lib/languages.ts";
import {
  decideVisitorLocale,
  indianLocaleFromLanguages,
  INDIAN_LOCALES,
  isIndiaVisitor,
  localeRedirectTarget,
  readRegionHintCookie,
  regionFromSearch,
  regionHintSetCookie,
  shippedIndianLocales,
} from "../src/lib/locale-geo.ts";
import { applyFrCaDecision, frCaRedirectExtras } from "../src/lib/fr-ca.ts";
import {
  detectedSheetLocale,
  languageSheetOptions,
  shouldShowLanguageSheet,
} from "../src/lib/india-language-sheet.ts";
import * as sheetLib from "../src/lib/india-language-sheet.ts";
import * as localeGeo from "../src/lib/locale-geo.ts";
import { en } from "../src/lib/copy-en.ts";
import { fr } from "../src/lib/copy-fr.ts";
import { EXTRA_LOCALES } from "../src/lib/extra-copy.ts";

register(new URL("./alias-loader.mjs", import.meta.url), import.meta.url);
const require = createRequire(import.meta.url);
const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const SHEET_KEYS = [
  "langSheetTitle",
  "langSheetLead",
  "langSheetOther",
  "langSheetContinue",
  "langSheetClose",
  "langSheetSuggested",
];

const IN = { country: "IN", region: "DL" };
const shipped = (code) => isShippedLocale(code) && !PENDING_LOCALES.includes(code);

// ---------------------------------------------------------------- detection matrix

test("IN + hi-IN → Hindi, IN + en-IN → English", () => {
  const hi = decideVisitorLocale({ ...IN, acceptLanguage: "hi-IN,hi;q=0.9,en;q=0.8" });
  assert.equal(hi.locale, "hi");
  assert.equal(hi.source, "india");
  assert.equal(hi.explicit, false);
  assert.equal(hi.india, true);

  const enIn = decideVisitorLocale({ ...IN, acceptLanguage: "en-IN,en;q=0.9,hi;q=0.8" });
  assert.equal(enIn.locale, "en");
  assert.equal(enIn.explicit, false);
  assert.equal(enIn.india, true);
});

test("IN + ta → Tamil only if shipped, else English", () => {
  const ta = decideVisitorLocale({ ...IN, acceptLanguage: "ta-IN,ta;q=0.9" });
  assert.equal(ta.locale, shipped("ta") ? "ta" : "en");
  assert.equal(ta.india, true);
});

test("IN + a pending code → English; pending codes are skipped, never picked", () => {
  for (const code of PENDING_LOCALES) {
    if (!INDIAN_LOCALES.includes(code)) continue;
    assert.equal(decideVisitorLocale({ ...IN, acceptLanguage: `${code}-IN,${code}` }).locale, "en", code);
    // Skipping a pending one still finds a shipped one further down.
    assert.equal(decideVisitorLocale({ ...IN, acceptLanguage: `${code}-IN,hi;q=0.5` }).locale, "hi", code);
  }
  for (const code of shippedIndianLocales()) {
    assert.ok(SHIPPED_LOCALES.includes(code));
    assert.ok(!PENDING_LOCALES.includes(code));
  }
});

test("matching is by primary subtag, in browser order, with q weights", () => {
  assert.equal(indianLocaleFromLanguages("hi-IN"), "hi");
  assert.equal(indianLocaleFromLanguages("pa-Guru-IN"), "pa");
  assert.equal(indianLocaleFromLanguages("HI_in"), "hi");
  assert.equal(indianLocaleFromLanguages("en-IN"), "en");
  assert.equal(indianLocaleFromLanguages("fr-FR,hi;q=0.5"), "hi", "a non-Indian, non-English language is skipped");
  assert.equal(indianLocaleFromLanguages("en;q=0.4,hi;q=0.9"), "hi", "q weights order the list");
  assert.equal(indianLocaleFromLanguages("hi;q=0,en-IN"), "en", "q=0 means not acceptable");
  assert.equal(indianLocaleFromLanguages("zh-CN,de"), null);
  assert.equal(indianLocaleFromLanguages(""), null);
  assert.equal(indianLocaleFromLanguages(null), null);
  // navigator.languages on the client: plain order.
  assert.equal(indianLocaleFromLanguages(["pa-IN", "hi-IN", "en-IN"]), "pa");
  assert.equal(indianLocaleFromLanguages(["en-IN", "hi-IN"]), "en");
  assert.equal(decideVisitorLocale({ ...IN, acceptLanguage: "zh-CN" }).locale, "en");
  assert.equal(decideVisitorLocale({ ...IN }).locale, "en");
});

test("?region=in and its saved hint mark India; it is never a language choice", () => {
  assert.equal(regionFromSearch("?region=in"), "in");
  assert.equal(regionFromSearch("?q=x&region=IN#top"), "in");
  assert.equal(regionFromSearch("?region=ca"), null);
  assert.equal(regionFromSearch(""), null);

  const viaQuery = decideVisitorLocale({ regionHint: regionFromSearch("?region=in"), acceptLanguage: "hi-IN" });
  assert.equal(viaQuery.locale, "hi");
  assert.equal(viaQuery.explicit, false, "the region hint is not a saved language");
  assert.equal(viaQuery.india, true);
  assert.equal(decideVisitorLocale({ regionHint: "in", acceptLanguage: "en-IN" }).locale, "en");

  const cookie = regionHintSetCookie("in", true);
  assert.match(cookie, /^kidease-region=in; Path=\/; Max-Age=\d+; SameSite=Lax; Secure$/);
  assert.equal(readRegionHintCookie("a=1; kidease-region=in"), "in");
  assert.equal(readRegionHintCookie("kidease-region=xx"), null);
  // The region hint never writes the language cookie.
  assert.doesNotMatch(cookie, /kidease-locale/);
  assert.equal(decideVisitorLocale({ regionHint: "in", cookie: null }).source, "default");
});

test("Cloudflare cf-ipcountry=IN marks India only when the Vercel country is missing", () => {
  assert.equal(isIndiaVisitor({ edgeCountry: "IN" }), true);
  assert.equal(isIndiaVisitor({ country: "CA", edgeCountry: "IN" }), false);
  assert.equal(isIndiaVisitor({ country: "in" }), true);
  assert.equal(decideVisitorLocale({ edgeCountry: "IN", acceptLanguage: "hi" }).locale, "hi");
});

test("a saved choice beats India and every browser signal", () => {
  const withSignals = { ...IN, regionHint: "in", acceptLanguage: "hi-IN" };
  for (const [input, locale, source] of [
    [{ cookie: "en" }, "en", "cookie"],
    [{ cookie: "fr" }, "fr", "cookie"],
    [{ profileChosen: true, profileLocale: "de" }, "de", "profile"],
    [{ queryLocale: "en" }, "en", "query"],
    [{ queryLocale: "zh", cookie: "hi" }, "zh", "query"],
  ]) {
    const decision = decideVisitorLocale({ ...withSignals, ...input });
    assert.equal(decision.locale, locale);
    assert.equal(decision.source, source);
    assert.equal(decision.explicit, true);
    assert.equal(decision.india, undefined, "no first-visit sheet after a saved choice");
  }
  // A saved pending code is not a choice (reads English, the same as before), so India applies.
  assert.equal(decideVisitorLocale({ ...withSignals, cookie: "ta" }).locale, shipped("ta") ? "ta" : "hi");
  // An unreadable profile still suppresses location.
  const unreadable = decideVisitorLocale({ ...withSignals, profileUnreadable: true });
  assert.equal(unreadable.locale, "en");
  assert.equal(unreadable.suppressGeo, true);
});

// ---------------------------------------------------------------- Canada regression

test("Canada is unchanged: CA-QC → French, CA-ON and others → English, whatever the browser says", () => {
  for (const acceptLanguage of [undefined, "en-CA", "hi-IN,hi", "pa-IN,pa;q=0.9", "fr-CA"]) {
    const qc = decideVisitorLocale({ country: "CA", region: "QC", acceptLanguage });
    assert.deepEqual(qc, { locale: "fr", explicit: false, source: "geo", suppressGeo: false }, String(acceptLanguage));
  }
  for (const region of ["ON", "BC", "AB", "MB", "NS"]) {
    for (const acceptLanguage of [undefined, "hi-IN,hi", "pa", "en-IN"]) {
      const decision = decideVisitorLocale({ country: "CA", region, acceptLanguage });
      assert.deepEqual(decision, { locale: "en", explicit: false, source: "default", suppressGeo: false });
    }
  }
  // cf-ipcountry cannot move a Canadian (Vercel country CA) into the India path.
  assert.equal(decideVisitorLocale({ country: "CA", region: "QC", edgeCountry: "IN", acceptLanguage: "hi" }).locale, "fr");
  assert.equal(decideVisitorLocale({ country: "CA", region: "ON", edgeCountry: "IN", acceptLanguage: "hi" }).locale, "en");
  // New Brunswick still follows the browser's English or French only (Hindi is ignored).
  assert.equal(decideVisitorLocale({ country: "CA", region: "NB", acceptLanguage: "hi-IN,fr;q=0.5" }).locale, "fr");
  assert.equal(decideVisitorLocale({ country: "CA", region: "NB", acceptLanguage: "hi-IN" }).locale, "en");
  // US and elsewhere stay English, even with a Hindi browser.
  assert.equal(decideVisitorLocale({ country: "US", region: "CA", acceptLanguage: "hi-IN" }).locale, "en");
  assert.equal(decideVisitorLocale({ country: "GB", acceptLanguage: "pa-IN" }).locale, "en");
});

test("Canada redirects are unchanged and India never redirects off an unprefixed page", () => {
  const doc = { method: "GET", accept: "text/html", secFetchDest: "document" };
  assert.equal(localeRedirectTarget({ ...doc, pathname: "/", country: "CA", region: "QC" }), "/fr");
  assert.equal(localeRedirectTarget({ ...doc, pathname: "/", country: "CA", region: "ON" }), null);
  assert.equal(localeRedirectTarget({ ...doc, pathname: "/", country: "IN", acceptLanguage: "hi-IN" }), null);
  assert.equal(localeRedirectTarget({ ...doc, pathname: "/", country: "IN", acceptLanguage: "en-IN" }), null);
  assert.equal(localeRedirectTarget({ ...doc, pathname: "/fr", country: "IN", acceptLanguage: "hi-IN" }), null);
});

test("FEATURE_FR_CA off keeps India's pick; the flag path is the same wrapper as before", () => {
  const extras = frCaRedirectExtras({ get: () => "hi-IN" }, {});
  const decision = applyFrCaDecision({ ...IN, acceptLanguage: "hi-IN" }, extras);
  assert.equal(decision.locale, "hi");
});

// ---------------------------------------------------------------- server: SSR + caching

async function serverModule() {
  return import("../src/lib/locale-choice.server.ts");
}

function documentRequest(url, headers = {}) {
  return new Request(url, {
    headers: { accept: "text/html", "sec-fetch-dest": "document", ...headers },
  });
}

test("server: an India first visit renders the detected language in place (no redirect)", async () => {
  const { localeDocumentDecision } = await serverModule();
  const hi = await localeDocumentDecision(
    documentRequest("https://www.kidease.ca/search", { "x-vercel-ip-country": "IN", "accept-language": "hi-IN,hi;q=0.9" }),
  );
  assert.equal(hi.redirect, null);
  assert.equal(hi.hint.locale, "hi");
  assert.equal(hi.hint.india, true);

  const viaDomain = await localeDocumentDecision(
    documentRequest("https://www.kidease.ca/?region=in", { "x-vercel-ip-country": "US", "accept-language": "pa-IN" }),
  );
  assert.equal(viaDomain.redirect, null);
  assert.equal(viaDomain.hint.locale, "pa");

  const cf = await localeDocumentDecision(
    documentRequest("https://www.kidease.ca/search", { "cf-ipcountry": "IN", "accept-language": "hi" }),
  );
  assert.equal(cf.hint.locale, "hi");

  const saved = await localeDocumentDecision(
    documentRequest("https://www.kidease.ca/search", {
      "x-vercel-ip-country": "IN",
      "accept-language": "hi-IN",
      cookie: "kidease-locale=en",
    }),
  );
  assert.equal(saved.hint.locale, "en");
  assert.equal(saved.hint.explicit, true);
});

test("server: Quebec still gets the one French hop and Ontario stays English", async () => {
  const { localeDocumentDecision } = await serverModule();
  const qc = await localeDocumentDecision(
    documentRequest("https://www.kidease.ca/", {
      "x-vercel-ip-country": "CA",
      "x-vercel-ip-country-region": "QC",
      "accept-language": "hi-IN",
    }),
  );
  assert.equal(qc.redirect?.status, 302);
  assert.equal(qc.redirect.headers.get("location"), "/fr");
  assert.equal(qc.redirect.headers.get("cache-control"), "private, no-store");
  assert.equal(qc.redirect.headers.get("vary"), "Cookie, Accept-Language, x-vercel-ip-country, x-vercel-ip-country-region");

  const on = await localeDocumentDecision(
    documentRequest("https://www.kidease.ca/", { "x-vercel-ip-country": "CA", "x-vercel-ip-country-region": "ON", "accept-language": "hi-IN" }),
  );
  assert.equal(on.redirect, null);
  assert.equal(on.hint.locale, "en");
  assert.equal(on.hint.india, undefined);
});

test("server: document responses Vary on the language signals; India stays out of shared caches", async () => {
  const { localeDocumentDecision, stampLocaleDocumentHeaders } = await serverModule();
  const ca = documentRequest("https://www.kidease.ca/search", { "x-vercel-ip-country": "CA", "x-vercel-ip-country-region": "ON" });
  const caHeaders = new Headers({ vary: "Accept-Encoding", "cache-control": "public, max-age=0, must-revalidate" });
  stampLocaleDocumentHeaders(ca, caHeaders, (await localeDocumentDecision(ca)).hint);
  assert.equal(caHeaders.get("vary"), "Accept-Encoding, Cookie, Accept-Language, x-vercel-ip-country, x-vercel-ip-country-region");
  assert.equal(caHeaders.get("cache-control"), "public, max-age=0, must-revalidate", "Canada caching is untouched");
  assert.equal(caHeaders.get("set-cookie"), null);

  const india = documentRequest("https://www.kidease.ca/search?region=in", { "accept-language": "hi-IN" });
  const inHeaders = new Headers({ "cache-control": "public, max-age=0, must-revalidate" });
  stampLocaleDocumentHeaders(india, inHeaders, (await localeDocumentDecision(india)).hint);
  assert.match(inHeaders.get("vary"), /Cookie, Accept-Language, x-vercel-ip-country, x-vercel-ip-country-region, cf-ipcountry/);
  assert.equal(inHeaders.get("cache-control"), "private, no-cache");
  // ?region=in is persisted as a region hint only.
  assert.match(inHeaders.get("set-cookie"), /^kidease-region=in; Path=\/;/);
  assert.doesNotMatch(inHeaders.get("set-cookie"), /kidease-locale/);

  // Already saved: no second Set-Cookie.
  const again = documentRequest("https://www.kidease.ca/search?region=in", { cookie: "kidease-region=in" });
  const againHeaders = new Headers();
  stampLocaleDocumentHeaders(again, againHeaders, (await localeDocumentDecision(again)).hint);
  assert.equal(againHeaders.get("set-cookie"), null);
});

test("root route loads an extra pack on the server and the client before first render", () => {
  const root = read("src/routes/__root.tsx");
  assert.match(root, /isExtraLocale\(visitorLocale\.locale\)/);
  assert.match(root, /await loadExtraCopy\(visitorLocale\.locale\)/);
  assert.match(root, /dir=\{isRtl\(locale\) \? "rtl" : undefined\}/);
  assert.match(root, /visitorLocale\?\.india === true && !s\.visitorLocale\.explicit/);
  assert.match(read("src/client.tsx"), /localeFromTag\(document\.documentElement\.lang\)/);
  assert.match(read("src/start.ts"), /stampLocaleDocumentHeaders\(request, result\.response\.headers, decision\.hint\)/);
});

// ---------------------------------------------------------------- copy

test("sheet copy exists in English, French and every shipped pack, translated", () => {
  for (const key of SHEET_KEYS) {
    assert.ok(en[key], `en ${key}`);
    assert.ok(fr[key] && fr[key] !== en[key] || key === "langSheetContinue" && fr[key] === "Continuer", `fr ${key}`);
  }
  for (const code of EXTRA_LOCALES) {
    const pack = JSON.parse(read(`src/lib/i18n/${code}.json`));
    for (const key of SHEET_KEYS) {
      assert.ok(pack[key], `${code} ${key}`);
      if (code !== "tl" || key !== "langSheetClose") assert.notEqual(pack[key], en[key], `${code} ${key} is translated`);
    }
  }
});

// ---------------------------------------------------------------- sheet logic

test("sheet lists English plus every shipped Indian language, own-script labels, nothing pending", () => {
  const { primary, other } = languageSheetOptions();
  assert.equal(primary[0].code, "en");
  assert.deepEqual(
    primary.slice(1).map((l) => l.code).sort(),
    shippedIndianLocales().slice().sort(),
  );
  for (const lang of [...primary, ...other]) {
    assert.ok(SHIPPED_LOCALES.includes(lang.code), lang.code);
    assert.equal(lang.native, LANGUAGES.find((l) => l.code === lang.code).native);
  }
  assert.deepEqual(
    [...primary, ...other].map((l) => l.code).sort(),
    [...SHIPPED_LOCALES].sort(),
    "Other languages reaches the rest of the shipped list",
  );
  assert.ok(other.some((l) => l.code === "fr"));
  assert.ok(other.find((l) => l.code === "ar").rtl);
});

test("sheet opens only on an India first visit and stays closed once dismissed or chosen", () => {
  const base = { india: true, explicit: false, savedLocale: null, dismissed: false };
  assert.equal(shouldShowLanguageSheet(base), true);
  assert.equal(shouldShowLanguageSheet({ ...base, india: false }), false, "Canada never sees it");
  assert.equal(shouldShowLanguageSheet({ ...base, explicit: true }), false);
  assert.equal(shouldShowLanguageSheet({ ...base, dismissed: true }), false);
  assert.equal(shouldShowLanguageSheet({ ...base, savedLocale: "hi" }), false);
  assert.equal(shouldShowLanguageSheet({ ...base, savedLocale: "ta" }), !shipped("ta") ? true : false);
});

test("pre-selection: the server's pick, else navigator.languages, else English", () => {
  assert.equal(detectedSheetLocale({ hintLocale: "hi", hintSource: "india", navigatorLanguages: ["pa"] }), "hi");
  assert.equal(detectedSheetLocale({ hintLocale: "en", hintSource: "default", navigatorLanguages: ["pa-IN", "en"] }), "pa");
  assert.equal(detectedSheetLocale({ hintLocale: "en", hintSource: "default", navigatorLanguages: ["ta-IN"] }), shipped("ta") ? "ta" : "en");
  assert.equal(detectedSheetLocale({ hintLocale: "en", hintSource: "default", navigatorLanguages: [] }), "en");
});

// ---------------------------------------------------------------- component

function sheetModule({ locale = "en", chosen = [] } = {}) {
  const copy = locale === "fr" ? fr : locale === "en" ? en : JSON.parse(read(`src/lib/i18n/${locale}.json`));
  const asChildOr = (tag) => ({ asChild, children, ...props }) =>
    asChild ? cloneElement(children, props) : createElement(tag, props, children);
  const deps = {
    "@radix-ui/react-dialog": {
      Root: ({ children }) => createElement(Fragment, null, children),
      Portal: ({ children }) => createElement(Fragment, null, children),
      Overlay: asChildOr("div"),
      Content: ({ children, ...props }) => createElement("div", { role: "dialog", ...props }, children),
      Title: asChildOr("h2"),
      Description: asChildOr("p"),
      Close: asChildOr("button"),
    },
    "@tanstack/react-router": { useRouteContext: () => ({ india: true, explicit: false, locale, source: "india" }) },
    "lucide-react": { Check: (p) => createElement("svg", p), X: (p) => createElement("svg", p) },
    "@/components/language-select": { useChooseLocale: () => (code) => chosen.push(code) },
    "@/lib/india-language-sheet": sheetLib,
    "@/lib/locale-geo": localeGeo,
    "@/lib/use-copy": { useCopy: () => ({ locale, t: (key) => copy[key] ?? en[key] }) },
    "@/lib/utils": { cn: (...parts) => parts.filter(Boolean).join(" ") },
  };
  const module = { exports: {} };
  const compiled = ts.transpileModule(read("src/components/india-language-sheet.tsx"), {
    compilerOptions: { module: ts.ModuleKind.CommonJS, jsx: ts.JsxEmit.ReactJSX, target: ts.ScriptTarget.ES2022 },
  }).outputText;
  new vm.Script(compiled).runInNewContext({
    module,
    exports: module.exports,
    require: (name) => {
      if (Object.hasOwn(deps, name)) return deps[name];
      assert.ok(["react", "react/jsx-runtime"].includes(name), `unexpected dependency ${name}`);
      return require(name);
    },
  });
  return { ...module.exports, copy };
}

function renderBody(props = {}, opts = {}) {
  const { LanguageSheetBody, copy } = sheetModule(opts);
  const { primary, other } = languageSheetOptions();
  const html = renderToStaticMarkup(
    createElement(
      "div",
      { role: "dialog", "aria-modal": "true" },
      createElement(LanguageSheetBody, {
        t: (key) => copy[key] ?? en[key],
        primary,
        other,
        selected: "hi",
        detected: "hi",
        showOther: false,
        onSelect: () => {},
        onShowOther: () => {},
        onContinue: () => {},
        ...props,
      }),
    ),
  );
  return { html, copy };
}

test("sheet component: labelled modal, own-script radios, detected pre-selected, Other languages collapsed", () => {
  const { html } = renderBody();
  assert.match(html, /role="dialog"/);
  assert.match(html, /aria-modal="true"/);
  assert.match(html, /<h2[^>]*>Choose your language<\/h2>/);
  assert.match(html, /You can change it later in the menu\./);
  assert.match(html, /<legend class="sr-only">Choose your language<\/legend>/);
  for (const lang of languageSheetOptions().primary) {
    assert.match(html, new RegExp(`lang="${lang.bcp47}"[^>]*>${lang.native}<`), lang.code);
  }
  assert.match(html, /type="radio"[^>]*checked="" value="hi"/);
  assert.doesNotMatch(html, /checked="" value="en"/);
  assert.equal((html.match(/checked=""/g) ?? []).length, 1);
  assert.match(html, /Suggested/);
  assert.match(html, /aria-expanded="false"[^>]*>Other languages</);
  assert.doesNotMatch(html, /Français/);
  assert.match(html, /aria-label="Close"/);
  assert.match(html, /data-ke="lang-sheet-continue"[^>]*>Continue</);
  for (const lang of languageSheetOptions().primary.concat(languageSheetOptions().other)) {
    if (PENDING_LOCALES.includes(lang.code)) assert.fail(`pending ${lang.code} listed`);
  }
  assert.doesNotMatch(html, /தமிழ்|తెలుగు|বাংলা/, "pending languages are not offered");
});

test("sheet component: Other languages opens the rest of the shipped list, RTL labels marked", () => {
  const { html } = renderBody({ showOther: true, selected: "en", detected: "en" });
  assert.match(html, /aria-expanded="true"/);
  assert.match(html, /lang="fr-CA"[^>]*>Français</);
  assert.match(html, /lang="ar" dir="rtl"[^>]*>العربية</);
  assert.match(html, /type="radio"[^>]*checked="" value="en"/);
  // Logical properties only, so the sheet mirrors under dir=rtl.
  const source = read("src/components/india-language-sheet.tsx");
  assert.doesNotMatch(source, /\b(?:ml|mr|pl|pr|text-left|text-right)-?\[?\d/);
  assert.match(source, /text-start/);
});

test("sheet component: phone-width bottom sheet with safe area, centred dialog from sm", () => {
  const source = read("src/components/india-language-sheet.tsx");
  assert.match(source, /fixed inset-x-0 bottom-0/);
  assert.match(source, /max-h-\[85dvh\]/);
  assert.match(source, /env\(safe-area-inset-bottom\)/);
  assert.match(source, /sm:left-1\/2 sm:top-1\/2/);
  assert.match(source, /min-h-11/);
  // Radix Dialog gives the focus trap, Escape and outside-tap close; closing remembers dismissal.
  assert.match(source, /@radix-ui\/react-dialog/);
  assert.match(source, /onOpenChange=\{\(next\) => \{\s*if \(next\) return;\s*rememberDismissed\(\);/);
  assert.match(source, /LANG_SHEET_DISMISS_KEY/);
  assert.match(source, /choose\(selected, \(\) => setOpen\(false\)\)/);
});

for (const locale of ["fr", ...EXTRA_LOCALES]) {
  test(`sheet component renders its strings in ${locale}`, () => {
    const { html, copy } = renderBody({}, { locale });
    const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/'/g, "&#x27;").replace(/"/g, "&quot;");
    for (const key of ["langSheetTitle", "langSheetLead", "langSheetOther", "langSheetContinue"]) {
      assert.ok(html.includes(esc(copy[key])), `${locale} ${key}`);
    }
    assert.ok(html.includes(`aria-label="${esc(copy.langSheetClose)}"`));
  });
}

test("sheet component: the container renders nothing on the server (opens after mount)", () => {
  const { IndiaLanguageSheet } = sheetModule();
  assert.equal(renderToStaticMarkup(createElement(IndiaLanguageSheet)), "");
});

test("the menu picker and the sheet save through the same path", () => {
  const select = read("src/components/language-select.tsx");
  assert.match(select, /export function useChooseLocale\(\)/);
  assert.match(select, /const choose = useChooseLocale\(\);/);
  assert.match(select, /choose\(next\);/);
  assert.match(read("src/components/india-language-sheet.tsx"), /useChooseLocale/);
});
