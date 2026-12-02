import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  INDIA_COPY,
  INDIA_COPY_KEYS,
  INDIA_LANGUAGE_NAMES,
  INDIA_LOCALE_TAGS,
  indiaCopy,
  indiaLanguage,
  indiaText,
} from "../src/lib/india/copy.ts";
import {
  centreTypeLabel,
  cityLabel,
  fieldErrorText,
  formatIndiaDate,
  formatIndiaPhone,
  slotLabel,
  statusLabel,
} from "../src/lib/india/format.ts";
import {
  CENTRE_TYPES,
  TOUR_MAX_DAYS_AHEAD,
  TOUR_REQUEST_STATUSES,
  TOUR_SLOTS,
  parseTourReply,
  parseTourRequest,
} from "../src/lib/india/tour-rules.ts";
import { INDIA, allowedLocales, getMarket, resolveLanguage } from "../src/lib/jurisdictions/index.ts";
import { LANGUAGES, PENDING_LOCALES, SHIPPED_LOCALES, isShippedLocale } from "../src/lib/languages.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const EN = INDIA_COPY["en-IN"];
const KN = INDIA_COPY["kn-IN"];
const KANNADA = /\p{Script=Kannada}/u;
const placeholders = (line) => [...line.matchAll(/\{([a-z]+)\}/g)].map((m) => m[1]).sort();

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

// ------------------------------------------------------------- the packs

test("India offers exactly Indian English and Kannada, and each has a full pack", () => {
  assert.deepEqual([...INDIA_LOCALE_TAGS], ["en-IN", "kn-IN"]);
  // The same two languages the market registry allows, in the same order.
  assert.deepEqual(
    allowedLocales(INDIA).map((l) => l.tag),
    [...INDIA_LOCALE_TAGS],
  );
  assert.equal(INDIA.locales.defaultTag, "en-IN");
  assert.deepEqual(Object.keys(INDIA_COPY), [...INDIA_LOCALE_TAGS]);

  assert.ok(INDIA_COPY_KEYS.length >= 80, `only ${INDIA_COPY_KEYS.length} lines`);
  assert.deepEqual(Object.keys(KN).sort(), Object.keys(EN).sort());
  for (const key of INDIA_COPY_KEYS) {
    for (const tag of INDIA_LOCALE_TAGS) {
      const line = INDIA_COPY[tag][key];
      assert.equal(typeof line, "string", `${tag}.${key}`);
      assert.ok(line.trim().length > 0, `${tag}.${key} is empty`);
      assert.equal(line, line.trim(), `${tag}.${key} has stray spaces`);
      assert.doesNotMatch(line, /TODO|FIXME|TBD|lorem|xxx/i, `${tag}.${key}`);
    }
    // The same blanks to fill in both languages.
    assert.deepEqual(placeholders(KN[key]), placeholders(EN[key]), key);
  }
});

test("Kannada lines are in Kannada script and English lines are not", () => {
  for (const key of INDIA_COPY_KEYS) {
    assert.match(KN[key], KANNADA, `kn-IN.${key} has no Kannada letters`);
    assert.doesNotMatch(EN[key], /[^\x20-\x7E]/, `en-IN.${key}`);
    // No other Indian script slipped in (Devanagari, Tamil, Telugu, Malayalam).
    assert.doesNotMatch(KN[key], /\p{Script=Devanagari}|\p{Script=Tamil}|\p{Script=Telugu}|\p{Script=Malayalam}/u, key);
    // A translated line is not the English line copied across.
    assert.notEqual(KN[key], EN[key], key);
  }
  // The only Latin words left in Kannada are the brand and the dialling code.
  for (const key of INDIA_COPY_KEYS) {
    const latin = KN[key].replace(/\{[a-z]+\}/g, "").match(/[A-Za-z]+/g) ?? [];
    for (const word of latin) assert.equal(word, "KidEase", `kn-IN.${key}: ${word}`);
  }
  assert.deepEqual(INDIA_LANGUAGE_NAMES, { "en-IN": "English", "kn-IN": "ಕನ್ನಡ" });
});

test("Indian English: British spelling, and nothing the pilot does not offer", () => {
  const all = Object.values(EN).join("\n");
  assert.match(all, /\bcentre\b/);
  for (const american of [/\bcenter\b/i, /\benroll\b/i, /\bzip\b/i, /\bcolor\b/i, /\bprogram\b(?!me)/i]) {
    assert.doesNotMatch(all, american, String(american));
  }
  assert.match(EN.pinLabel, /PIN code/);
  assert.doesNotMatch(all, /postal code|province|\$|CAD|₹|INR/i);
});

test("no line promises something that is off, and no line is legal text", () => {
  for (const tag of INDIA_LOCALE_TAGS) {
    const all = Object.values(INDIA_COPY[tag]).join("\n");
    // SMS, push, chat, payments, subscriptions, reviews and the waitlist are off for India.
    for (const banned of [
      /\bSMS\b/i,
      /text message/i,
      /\bpush\b/i,
      /notif/i,
      /\bchat\b/i,
      /WhatsApp/i,
      /subscri/i,
      /\bplan\b/i,
      /\bpremium\b/i,
      /waitlist/i,
      /review/i,
      /rating/i,
      /free forever/i,
      /guarantee/i,
      /licen[cs]ed/i,
      /government/i,
    ]) {
      assert.doesNotMatch(all, banned, `${tag} ${banned}`);
    }
    // Owner and counsel write the notices. Nothing here names a law or a duty.
    for (const legal of [
      /DPDP/i,
      /POCSO/i,
      /CERT-?In/i,
      /\bIT Rules\b/i,
      /Grievance Officer/i,
      /governing law/i,
      /\bconsent\b/i,
      /\b72 hours?\b/i,
      /\b18\b/,
      /TODO_OWNER/,
    ]) {
      assert.doesNotMatch(all, legal, `${tag} ${legal}`);
    }
  }
  // The one line about money says there is none to pay here.
  const money = INDIA_COPY_KEYS.filter((key) => /\bpay|payment|fee|price|cost|free\b/i.test(EN[key]));
  assert.deepEqual(money, ["noPayment"]);
  assert.equal(EN.noPayment, "You do not pay anything on KidEase to ask for a tour.");
  assert.equal(getMarket("IN").capabilities.payments, false);
  assert.equal(getMarket("IN").capabilities.subscriptions, false);
});

test("no field asks about a child; the only child wording tells people not to enter it", () => {
  const mentionsChild = INDIA_COPY_KEYS.filter((key) => /\bchild(ren)?\b|\bkid\b|\bbaby\b|\bson\b|\bdaughter\b/i.test(EN[key]));
  assert.deepEqual(mentionsChild.sort(), ["deskNoChildData", "formAdultOnly"]);
  assert.match(EN.formAdultOnly, /Do not enter a child's name, age or any other detail about a child/);
  assert.match(EN.deskNoChildData, /^Do not ask families for a child's details/);
  // Every form field label has a matching field in the tour request, and nothing more.
  const fields = INDIA_COPY_KEYS.filter((key) => /^field[A-Z][a-z]+$/.test(key)).sort();
  assert.deepEqual(fields, ["fieldDate", "fieldEmail", "fieldName", "fieldPhone", "fieldSlot"]);
  // "childcare" (the service) is fine; a child's own details are not asked for.
  for (const key of fields) assert.doesNotMatch(EN[key], /child|age|birth|born|allerg|medical|health/i, key);
  // Kannada: ಮಗು (child) appears only in the same two lines.
  const knChild = INDIA_COPY_KEYS.filter((key) => /ಮಗು|ಮಗುವಿನ/.test(KN[key]));
  assert.deepEqual(knChild.sort(), ["deskNoChildData", "formAdultOnly"]);
});

test("the first screen says what KidEase is, why it helps and the one next step", () => {
  for (const tag of INDIA_LOCALE_TAGS) {
    const copy = INDIA_COPY[tag];
    for (const key of ["brandLine", "listTitle", "listLead", "pilotNote", "askTour"]) {
      assert.ok(copy[key], `${tag}.${key}`);
    }
  }
  assert.match(EN.brandLine, /^KidEase helps families find childcare\.$/);
  // Coverage is never claimed beyond the pilot city.
  assert.match(EN.pilotNote, /pilot.*\{city\} only/);
  assert.match(EN.cityNotServedBody, /\{city\} only/);
  assert.doesNotMatch(Object.values(EN).join("\n"), /across India|all of India|nationwide|every city/i);
  // Every dead end offers a way on.
  for (const [state, next] of [
    ["emptyList", "emptyList"],
    ["cityNotServedTitle", "goToCity"],
    ["wrongMarketTitle", "goHome"],
    ["pausedTitle", "pausedBody"],
    ["myToursEmpty", "browseCentres"],
  ]) {
    assert.ok(EN[state] && EN[next] && KN[state] && KN[next], `${state} -> ${next}`);
  }
  // A pause leaves earlier requests and help working, and says so.
  assert.match(EN.pausedBody, /earlier requests and help still work/);
});

test("lines stay short enough for a phone, in both languages", () => {
  const BUTTONS = [
    "askTour",
    "signIn",
    "confirmButton",
    "submitRequest",
    "browseCentres",
    "cancelRequest",
    "replyConfirm",
    "replyDecline",
    "replyPropose",
    "goHome",
  ];
  for (const tag of INDIA_LOCALE_TAGS) {
    for (const key of BUTTONS) {
      assert.ok(INDIA_COPY[tag][key].length <= 28, `${tag}.${key} is long for a button`);
    }
    for (const key of INDIA_COPY_KEYS) {
      assert.ok(INDIA_COPY[tag][key].length <= 130, `${tag}.${key} is ${INDIA_COPY[tag][key].length} long`);
      // Sentences end with a full stop; labels and titles do not.
      if (/^(err|.*Body$|.*Help$|.*Lead$|.*Note$)/.test(key)) {
        assert.match(INDIA_COPY[tag][key], /[.]$/, `${tag}.${key}`);
      }
    }
  }
});

// ------------------------------------------------------------- language

test("language is a preference inside India: Kannada or Indian English, never another market's", () => {
  for (const pref of ["kn", "KN", "kn-IN", "kn_in", " kn-in "]) {
    assert.deepEqual(indiaLanguage(pref), { tag: "kn-IN", source: "preference" }, pref);
  }
  for (const pref of ["en", "en-IN", "en-CA", "en-GB", "en-US"]) {
    assert.deepEqual(indiaLanguage(pref), { tag: "en-IN", source: "preference" }, pref);
  }
  // A language India does not offer reads Indian English. Nothing falls back to Canada's packs.
  for (const pref of [undefined, null, "", "fr", "fr-CA", "hi", "hi-IN", "ta", "pa", "zh", "xx", "kannada"]) {
    assert.deepEqual(indiaLanguage(pref), { tag: "en-IN", source: "market-default" }, String(pref));
  }
  // The same answer as the market rules, which this wraps.
  assert.deepEqual(resolveLanguage({ market: "IN", preference: "kn" }), {
    kind: "tag",
    tag: "kn-IN",
    pack: "kn",
    source: "preference",
  });
  // Canada's answer does not change: the app's own language system decides there.
  for (const pref of ["kn", "kn-IN", "en-IN", "fr", "en"]) {
    assert.deepEqual(resolveLanguage({ market: "CA", preference: pref }), { kind: "app" });
  }

  const kn = indiaCopy("kn");
  assert.equal(kn.tag, "kn-IN");
  assert.equal(kn.dir, "ltr");
  assert.equal(kn.t("askTour"), KN.askTour);
  assert.equal(indiaCopy("fr").t("askTour"), EN.askTour);
});

test("blanks are filled, and a missing value is never shown as a raw {name}", () => {
  assert.equal(
    indiaText("en-IN", "listTitle", { city: "Bengaluru" }),
    "Daycares and preschools in Bengaluru",
  );
  assert.equal(indiaText("kn-IN", "listTitle", { city: "ಬೆಂಗಳೂರು" }), "ಬೆಂಗಳೂರು: ಡೇಕೇರ್ ಮತ್ತು ಪ್ರಿಸ್ಕೂಲ್‌ಗಳು");
  assert.equal(
    indiaText("en-IN", "deskAsked", { name: "Asha Rao", date: "Thu, 10 December 2026", slot: "Morning" }),
    "Asha Rao asked for Thu, 10 December 2026, Morning.",
  );
  for (const tag of INDIA_LOCALE_TAGS) {
    for (const key of INDIA_COPY_KEYS) {
      assert.doesNotMatch(indiaText(tag, key), /[{}]/, `${tag}.${key}`);
      assert.doesNotMatch(indiaText(tag, key, {}), /[{}]/, `${tag}.${key}`);
    }
  }
  // A value is text, never markup or another blank to fill.
  assert.equal(
    indiaText("en-IN", "formTitle", { centre: "{city} <b>x</b>" }),
    "Ask {city} <b>x</b> for a tour",
  );
  // Kannada never glues an ending onto a name, so any centre or city name reads correctly.
  for (const key of INDIA_COPY_KEYS) {
    assert.doesNotMatch(KN[key], /\{[a-z]+\}\p{Script=Kannada}/u, `kn-IN.${key}`);
  }
});

// ------------------------------------------------------------- formats

test("English dates read day before month, a date never shifts, and Kannada dates are in Kannada", () => {
  assert.equal(formatIndiaDate("2026-12-10", "en-IN"), "Thu, 10 December 2026");
  assert.equal(formatIndiaDate("2027-01-01", "en-IN"), "Fri, 1 January 2027");
  const kn = formatIndiaDate("2026-12-10", "kn-IN");
  assert.match(kn, KANNADA);
  assert.match(kn, /10/);
  assert.match(kn, /2026/);
  assert.doesNotMatch(kn, /[A-Za-z]/);
  // Digits stay 0-9 in both languages, as on Indian forms and phones.
  assert.doesNotMatch(kn, /(?![0-9])\p{Nd}/u);
  for (const bad of ["", "10/12/2026", "2026-02-30", null, undefined, 20261210]) {
    assert.equal(formatIndiaDate(bad, "en-IN"), "");
    assert.equal(formatIndiaDate(bad, "kn-IN"), "");
  }
});

test("phone, place and fixed choices have words in both languages", () => {
  assert.equal(formatIndiaPhone("+919876543210"), "+91 98765 43210");
  for (const other of ["", null, undefined, "+12045550100", "9876543210", "a@b.in"]) {
    assert.equal(formatIndiaPhone(other), String(other ?? ""));
  }
  assert.equal(getMarket("IN").callingCode, "+91");
  assert.match(EN.fieldPhoneHelp, /\+91/);
  assert.match(KN.fieldPhoneHelp, /\+91/);

  for (const tag of INDIA_LOCALE_TAGS) {
    for (const slot of TOUR_SLOTS) assert.ok(slotLabel(slot, tag));
    for (const status of TOUR_REQUEST_STATUSES) assert.ok(statusLabel(status, tag));
    for (const type of CENTRE_TYPES) assert.ok(centreTypeLabel(type, tag));
    // Every candidate pilot city has a name; a city that is not one has none.
    for (const city of INDIA.serviceArea.candidates) assert.ok(cityLabel(city.id, tag), city.id);
    for (const other of ["mumbai", "toronto", "", "*"]) assert.equal(cityLabel(other, tag), "");
  }
  assert.equal(cityLabel("bengaluru", "en-IN"), "Bengaluru");
  assert.equal(cityLabel(" BENGALURU ", "kn-IN"), "ಬೆಂಗಳೂರು");
  assert.equal(slotLabel("evening", "kn-IN"), "ಸಂಜೆ");
  assert.equal(statusLabel("new_time_proposed", "en-IN"), "The centre offered another time");
  assert.equal(new Set(TOUR_SLOTS.map((slot) => slotLabel(slot, "kn-IN"))).size, TOUR_SLOTS.length);
  assert.equal(
    new Set(TOUR_REQUEST_STATUSES.map((s) => statusLabel(s, "kn-IN"))).size,
    TOUR_REQUEST_STATUSES.length,
  );
});

test("every error the form can raise has words in both languages", () => {
  const TODAY = "2026-12-02";
  const seen = new Set();
  const collect = (parsed) => {
    assert.equal(parsed.ok, false);
    for (const error of parsed.errors) seen.add(error);
  };
  collect(parseTourRequest(null, TODAY));
  collect(parseTourRequest({ childName: "x" }, TODAY));
  collect(parseTourRequest({ centreId: "c", adultName: "A", contactPhone: "1", contactEmail: "x" }, TODAY));
  collect(parseTourReply({ kind: "nope" }, TODAY));
  collect(parseTourReply({ kind: "propose_time" }, TODAY));
  assert.ok(seen.size >= 11, [...seen].join(","));
  for (const error of seen) {
    for (const tag of INDIA_LOCALE_TAGS) {
      const text = fieldErrorText(error, tag);
      assert.ok(text.length > 0, `${tag} ${error}`);
      assert.doesNotMatch(text, /[{}]/, `${tag} ${error}`);
    }
  }
  assert.equal(
    fieldErrorText("preferredDate", "en-IN"),
    `Pick a date from tomorrow up to ${TOUR_MAX_DAYS_AHEAD} days from now.`,
  );
  assert.match(fieldErrorText("preferredDate", "kn-IN"), new RegExp(`${TOUR_MAX_DAYS_AHEAD}`));
  // A tampered form is told to refresh. It is never told which field was refused.
  assert.equal(fieldErrorText("unknown-field", "en-IN"), EN.errForm);
  assert.doesNotMatch(EN.errForm, /child|field|unknown/i);
});

// ------------------------------------------------- Canada is untouched

test("Canada's language system is unchanged: Kannada is still pending there and no pack was added", () => {
  assert.deepEqual([...SHIPPED_LOCALES], ["en", "fr", "zh", "yue", "pa", "es", "ar", "tl", "it", "de"]);
  assert.ok(PENDING_LOCALES.includes("kn"));
  assert.equal(isShippedLocale("kn"), false);
  assert.equal(LANGUAGES.find((l) => l.code === "kn").bcp47, "kn-CA");
  // The eight packs are the eight packs. There is no kn.json, hi.json or en-IN.json.
  assert.deepEqual(
    readdirSync(join(root, "src/lib/i18n")).sort(),
    ["ar.json", "de.json", "es.json", "it.json", "pa.json", "tl.json", "yue.json", "zh.json"],
  );
  // India's words do not read Canada's, and Canada's do not read India's.
  for (const file of ["src/lib/india/copy.ts", "src/lib/india/format.ts"]) {
    const imports = [...read(file).matchAll(/from\s+"([^"]+)"/g)].map((m) => m[1]);
    assert.ok(imports.length > 0, file);
    for (const from of imports) {
      assert.match(from, /^(\.\/(copy|tour-rules)\.ts|\.\.\/jurisdictions\/(resolve|registry)\.ts)$/, `${file}: ${from}`);
    }
  }
  for (const file of ["src/lib/copy.ts", "src/lib/copy-en.ts", "src/lib/copy-fr.ts", "src/lib/copy-runtime.ts", "src/lib/languages.ts"]) {
    assert.doesNotMatch(read(file), /india\/|INDIA_COPY|en-IN|kn-IN/, file);
  }
});

test("only the India screens read India's words", () => {
  const indiaDir = join(root, "src/lib/india");
  const users = walk(join(root, "src"))
    .filter((file) => /\.(ts|tsx)$/.test(file) && !file.startsWith(indiaDir))
    .filter((file) => /(from|import\()\s*["'][^"']*india\/(copy|format)(\.ts)?["']/.test(readFileSync(file, "utf8")))
    .map((file) => relative(root, file).replaceAll("\\", "/"))
    .sort();
  // The India screens and nothing else. No Canadian page, component or mail reads them.
  assert.deepEqual(users, ["src/components/india-screens.tsx"]);
  // The file says plainly that the Kannada has had no native review.
  assert.match(read("src/lib/india/copy.ts"), /No native speaker\s+\*?\s*has reviewed it/);
  assert.match(read("docs/jurisdictions.md"), /Kannada[^.]*has not been\s+reviewed by a native speaker/);
});
