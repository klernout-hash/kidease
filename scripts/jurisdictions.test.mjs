/**
 * Jurisdiction framework: registry, precedence, routing, Canada unchanged,
 * India gated off, placeholders block launch, strict separation, market
 * isolation and children's-data rules. See docs/jurisdictions.md.
 */
import { register } from "node:module";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";

register(new URL("./extensionless-loader.mjs", import.meta.url), import.meta.url);

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
const sha = (s) => createHash("sha256").update(s).digest("hex");

const { CANADA, INDIA, JURISDICTION_REGISTRY, listJurisdictions, subdivisionCode } = await import("../src/lib/jurisdictions/registry.ts");
const { TODO_OWNER, COUNTRY_CODES } = await import("../src/lib/jurisdictions/types.ts");
const R = await import("../src/lib/jurisdictions/resolve.ts");
const M = await import("../src/lib/jurisdictions/market.ts");
const C = await import("../src/lib/jurisdictions/child-data.ts");
const { launchBlockers, officerPublishable } = await import("../src/lib/jurisdictions/launch.ts");
const LP = await import("../src/lib/jurisdictions/legal-pages.ts");
const { CA_PACK } = await import("../src/lib/jurisdictions/packs/ca.ts");
const { IN_PACK } = await import("../src/lib/jurisdictions/packs/in.ts");
const { FLAG_DEFAULTS, FEATURE_FLAG_KEYS } = await import("../src/lib/flags.ts");
const { jurisdictionInEnabled } = await import("../src/lib/features.ts");
const { sanitizeProductProperties } = await import("../src/lib/product-events.ts");
const { sessionReplayEnabled } = await import("../src/lib/posthog.ts");
const { sponsoredSlotAllowed } = await import("../src/lib/sponsored-flag.ts");
const { listingSubsidy } = await import("../src/lib/fee-program.ts");
const { renderBrandedEmail, renderBrandedText } = await import("../src/lib/email-layout.ts");
const legalCopy = await import("../src/lib/legal-copy.ts");
const sms = await import("../src/lib/sms-legal.ts");

const OFF = R.availableCountries({});
const ON = R.availableCountries({ FEATURE_JURISDICTION_IN: true });

/* ---------------- registry ---------------- */

test("registry: one entry per country, Canada live, India draft behind its flag", () => {
  assert.deepEqual(Object.keys(JURISDICTION_REGISTRY), [...COUNTRY_CODES]);
  assert.deepEqual(listJurisdictions().map((j) => j.code), ["CA", "IN"]);
  assert.equal(CANADA.flag, null);
  assert.equal(CANADA.launch, true);
  assert.equal(CANADA.draft, false);
  assert.equal(INDIA.flag, "FEATURE_JURISDICTION_IN");
  assert.equal(INDIA.launch, false);
  assert.equal(INDIA.draft, true);
  assert.equal(CANADA.currency, "CAD");
  assert.equal(INDIA.currency, "INR");
  assert.deepEqual([CANADA.payments.processor, CANADA.payments.available], ["stripe", true]);
  assert.deepEqual([INDIA.payments.processor, INDIA.payments.available], ["razorpay", false]);
  assert.equal(CANADA.marketingConsent.regime, "CASL");
  assert.equal(INDIA.marketingConsent.regime, "DPDP");
  assert.equal(INDIA.childData.childUnderAge, 18);
  assert.equal(INDIA.childData.consentMechanism, "verifiable-parental-consent");
  assert.equal(CANADA.childData.consentMechanism, "parental-consent");
  assert.deepEqual(INDIA.breachNotice.notify, ["users", "regulator"]);
  assert.equal(INDIA.breachNotice.regulatorDeadlineHours, 72);
  assert.equal(INDIA.dataResidency.storedIn, "United States");
  assert.equal(INDIA.childcareRegulation.sourced, false);
  const go = INDIA.officers.find((o) => o.role === "grievance-officer");
  assert.equal(go.ackHours, 24);
  assert.equal(go.resolveDays, 15);
  assert.ok(CANADA.officers.some((o) => o.role === "privacy-officer"));
});

test("registry: subdivisions include every Canadian province (with Quebec) and Indian state codes with aliases", () => {
  assert.equal(CANADA.subdivisions.length, 13);
  const qc = CANADA.subdivisions.find((s) => s.code === "QC");
  assert.equal(qc.childUnderAgeOverride, 14);
  assert.equal(INDIA.subdivisions.length, 36);
  assert.equal(subdivisionCode("IN", "IN-MH"), "MH");
  assert.equal(subdivisionCode("IN", "TG"), "TS");
  assert.equal(subdivisionCode("CA", "Québec"), "QC");
  assert.equal(subdivisionCode("CA", "ZZ"), null);
  assert.ok(INDIA.subdivisions.every((s) => s.childcareRegistryUrl === null), "no invented Indian registry links");
});

/* ---------------- precedence ---------------- */

test("user rules: legal page > profile residence > geo > domain > Canada", () => {
  const all = { available: ON, legalPageCountry: "in", residenceCountry: "CA", geoCountry: "CA", host: "kidease.ca" };
  assert.equal(R.resolveUserJurisdiction(all).source, "legal-page");
  assert.equal(R.resolveUserJurisdiction(all).country, "IN");
  assert.deepEqual(
    [R.resolveUserJurisdiction({ ...all, legalPageCountry: null, residenceCountry: "IN" }).country, R.resolveUserJurisdiction({ ...all, legalPageCountry: null, residenceCountry: "IN" }).source],
    ["IN", "profile"],
  );
  const geo = R.resolveUserJurisdiction({ available: ON, geoCountry: "IN", geoRegion: "IN-KA", host: "kidease.ca" });
  assert.deepEqual([geo.country, geo.source, geo.subdivision], ["IN", "geo", "KA"]);
  const dom = R.resolveUserJurisdiction({ available: ON, host: "www.kidease.co.in" });
  assert.deepEqual([dom.country, dom.source], ["IN", "domain"]);
  const none = R.resolveUserJurisdiction({ available: ON });
  assert.deepEqual([none.country, none.source], ["CA", "default"]);
  assert.deepEqual(R.PRECEDENCE_USER, ["legal-page", "profile", "geo", "domain", "default"]);
});

test("user rules: profile residence beats geo (a Canadian resident travelling in India keeps Canadian terms)", () => {
  const r = R.resolveUserJurisdiction({ available: ON, residenceCountry: "CA", residenceSubdivision: "QC", geoCountry: "IN" });
  assert.deepEqual([r.country, r.subdivision, r.source], ["CA", "QC", "profile"]);
  assert.equal(R.childUnderAge(r), 14);
});

test("user rules: with FEATURE_JURISDICTION_IN off, India is skipped at every step", () => {
  assert.deepEqual(OFF, ["CA"]);
  for (const input of [{ legalPageCountry: "IN" }, { residenceCountry: "IN" }, { geoCountry: "IN" }, { host: "kidease.co.in" }]) {
    const r = R.resolveUserJurisdiction({ available: OFF, ...input });
    assert.equal(r.country, "CA", JSON.stringify(input));
  }
});

test("geo headers: Cloudflare first, then Vercel", () => {
  const h = (o) => ({ get: (k) => o[k] ?? null });
  assert.deepEqual(R.geoFromHeaders(h({ "cf-ipcountry": "IN", "x-vercel-ip-country": "CA" })), { country: "IN", region: null });
  assert.deepEqual(R.geoFromHeaders(h({ "x-vercel-ip-country": "CA", "x-vercel-ip-country-region": "QC" })), { country: "CA", region: "QC" });
  assert.equal(R.countryFromHost("kidease.ca:443"), "CA");
  assert.equal(R.countryFromHost("evil-kidease.co.in.example.com"), null);
});

test("listing rules follow the listing's country; bookings follow the listing; no country = Canada", () => {
  const legacy = R.resolveListingJurisdiction({ available: OFF, subdivision: "MB" });
  assert.deepEqual([legacy.country, legacy.subdivision, legacy.visible, legacy.source], ["CA", "MB", true, "default"]);
  const inOff = R.resolveListingJurisdiction({ available: OFF, country: "IN", subdivision: "MH" });
  assert.equal(inOff.visible, false, "an Indian listing is never shown while the flag is off");
  const inOn = R.resolveBookingJurisdiction({ available: ON, country: "IN", subdivision: "MH" });
  assert.deepEqual([inOn.country, inOn.subdivision, inOn.visible, inOn.jurisdiction.currency], ["IN", "MH", true, "INR"]);
  assert.equal(R.resolveListingJurisdiction({ available: ON, country: "XX" }).visible, false);
});

test("cross-border booking notice only when the listing's country differs from the user's", () => {
  const caUser = R.resolveUserJurisdiction({ available: ON, residenceCountry: "CA" });
  const caListing = R.resolveListingJurisdiction({ available: ON });
  const inListing = R.resolveListingJurisdiction({ available: ON, country: "IN" });
  assert.equal(R.crossBorderBooking(caListing, caUser), null);
  assert.deepEqual(R.crossBorderBooking(inListing, caUser), { listingCountry: "IN", userCountry: "CA" });
  assert.equal(LP.marketUi("IN").bookingGoverned, "This booking is governed by India rules.");
});

test("language and currency are separate from country; prices never use a guessed rate", () => {
  const user = R.resolveUserJurisdiction({ available: ON, residenceCountry: "CA" });
  assert.equal(R.displayCurrency({ user }), "CAD");
  assert.equal(R.displayCurrency({ user, chosen: "inr" }), "INR");
  const noRate = R.priceDisplay({ chargeMinor: 500000, chargeCurrency: "INR", viewerCurrency: "CAD" });
  assert.deepEqual([noRate.shownCurrency, noRate.shownMinor, noRate.converted, noRate.chargedIn], ["INR", 500000, false, "INR"]);
  const rated = R.priceDisplay({ chargeMinor: 100000, chargeCurrency: "INR", viewerCurrency: "CAD", rate: 0.016 });
  assert.deepEqual([rated.shownCurrency, rated.shownMinor, rated.converted, rated.chargedIn], ["CAD", 1600, true, "INR"]);
  const same = R.priceDisplay({ chargeMinor: 1000, chargeCurrency: "CAD", viewerCurrency: "CAD", rate: 2 });
  assert.equal(same.chargedIn, null);
  assert.equal(LP.chargedInLine("IN", "INR", "hi"), "INR में लिया जाएगा");
  assert.equal(LP.chargedInLine("CA", "CAD", "fr"), "Facturé en CAD");
});

/* ---------------- routing ---------------- */

test("routing with the flag off (production): Canada aliases redirect, India is a 404", () => {
  const d = (country, doc) => LP.decideLegalRoute({ country, doc, available: OFF });
  assert.deepEqual(d("ca", "terms"), { kind: "redirect", to: "/terms", status: 301 });
  assert.deepEqual(d("CA", "privacy"), { kind: "redirect", to: "/privacy", status: 301 });
  assert.deepEqual(d("ca", "cookies"), { kind: "redirect", to: "/cookies", status: 301 });
  assert.deepEqual(d("ca", "grievance"), { kind: "redirect", to: "/privacy", status: 301 });
  for (const doc of ["terms", "privacy", "cookies", "grievance"]) assert.deepEqual(d("in", doc), { kind: "not-found" });
  assert.deepEqual(d("us", "terms"), { kind: "not-found" });
  assert.deepEqual(d("ca", "refunds"), { kind: "not-found" });
});

test("routing with the flag on: Canada renders with canonical /terms, India renders, grievance stays closed", () => {
  const d = (country, doc) => LP.decideLegalRoute({ country, doc, available: ON });
  assert.deepEqual(d("ca", "terms"), { kind: "render", country: "CA", doc: "terms", canonical: "/terms" });
  assert.deepEqual(d("in", "terms"), { kind: "render", country: "IN", doc: "terms", canonical: "/legal/in/terms" });
  assert.deepEqual(d("in", "privacy"), { kind: "render", country: "IN", doc: "privacy", canonical: "/legal/in/privacy" });
  assert.deepEqual(d("in", "cookies"), { kind: "redirect", to: "/legal/in/privacy#cookies", status: 301 });
  assert.deepEqual(d("in", "grievance"), { kind: "unavailable", country: "IN", doc: "grievance" });
});

test("route file and generated tree register /legal/$country/$doc", () => {
  assert.ok(existsSync(new URL("../src/routes/legal.$country.$doc.tsx", import.meta.url)));
  const tree = read("src/routeTree.gen.ts");
  assert.match(tree, /'\/legal\/\$country\/\$doc': typeof LegalCountryDocRoute/);
  const route = read("src/routes/legal.$country.$doc.tsx");
  assert.match(route, /readLegalRoute/);
  assert.match(route, /noindex, nofollow/);
});

/* ---------------- Canada unchanged ---------------- */

test("Canada unchanged: Canadian legal copy is byte-identical to the origin/main snapshot", () => {
  const snap = JSON.parse(read("scripts/fixtures/ca-legal-snapshot.json"));
  const docs = {
    "terms.en": sms.withSmsSection(legalCopy.TERMS_V2_EN, sms.SMS_TERMS_EN),
    "terms.fr": sms.withSmsSection(legalCopy.TERMS_V2_FR, sms.SMS_TERMS_FR),
    "privacy.en": sms.withSmsSection(legalCopy.PRIVACY_V2_EN, sms.SMS_PRIVACY_EN),
    "privacy.fr": sms.withSmsSection(legalCopy.PRIVACY_V2_FR, sms.SMS_PRIVACY_FR),
    "cookies.en": legalCopy.COOKIES_V2_EN,
    "cookies.fr": legalCopy.COOKIES_V2_FR,
  };
  for (const [k, doc] of Object.entries(docs)) assert.equal(sha(JSON.stringify(doc)), snap.docs[k].sha256, k);
  for (const [file, hash] of Object.entries(snap.sources)) assert.equal(sha(readFileSync(new URL(`../${file}`, import.meta.url))), hash, file);
});

test("Canada unchanged: the Canadian pack serves the same docs the live /terms, /privacy, /cookies build", () => {
  const snap = JSON.parse(read("scripts/fixtures/ca-legal-snapshot.json"));
  const map = { "terms.en": ["ca.terms", "en"], "terms.fr": ["ca.terms", "fr"], "privacy.en": ["ca.privacy", "en"], "privacy.fr": ["ca.privacy", "fr"], "cookies.en": ["ca.cookies", "en"], "cookies.fr": ["ca.cookies", "fr"] };
  for (const [k, [key, loc]] of Object.entries(map)) assert.equal(sha(JSON.stringify(CA_PACK.docs[key][loc])), snap.docs[k].sha256, k);
  for (const doc of ["terms", "privacy", "cookies"]) {
    assert.equal(LP.legalPageModel({ country: "CA", doc, requestedLocale: "fr" }).locale, "fr");
    assert.equal(LP.legalPageModel({ country: "CA", doc, requestedLocale: "hi" }).locale, "en");
  }
});

test("Canada unchanged: email footer, subsidy pill, search scope and analytics are identical for Canadian inputs", () => {
  const input = { locale: "en", preheader: "p", heading: "Hello", blocks: [{ kind: "p", text: "Body" }], unsubscribeUrl: "https://www.kidease.ca/unsubscribe?t=1" };
  const base = renderBrandedEmail(input);
  assert.equal(renderBrandedEmail({ ...input, market: "CA" }), base);
  assert.equal(renderBrandedEmail({ ...input, market: null }), base);
  assert.match(base, /Winnipeg, Manitoba, Canada/);
  assert.match(base, /\/privacy" style=/);
  assert.equal(renderBrandedText({ ...input, market: "CA" }), renderBrandedText(input));
  const mb = { province: "MB", name: "Little Stars", feeProgram: "mb-10-day", feeConfirmed: true };
  assert.deepEqual(listingSubsidy({ ...mb, country: "CA" }), listingSubsidy(mb));
  const cards = [{ id: "a" }, { id: "b", country: "CA" }];
  assert.equal(M.scopeToMarket(cards, "CA"), cards, "same array back for Canada");
  const props = { source: "listing", child_count_bucket: "1-5" };
  assert.deepEqual(sanitizeProductProperties("multi_child_search_run", props), sanitizeProductProperties("multi_child_search_run", props, { country: "CA" }));
  assert.deepEqual(sanitizeProductProperties("multi_child_search_run", props), { source: "listing", child_count_bucket: "1-5" });
});

/* ---------------- India gated off ---------------- */

test("India is gated off by default", () => {
  assert.ok(FEATURE_FLAG_KEYS.includes("FEATURE_JURISDICTION_IN"));
  assert.equal(FLAG_DEFAULTS.FEATURE_JURISDICTION_IN, false);
  assert.equal(jurisdictionInEnabled({}), false);
  assert.equal(jurisdictionInEnabled({ FEATURE_JURISDICTION_IN: "1" }), true);
  assert.match(read(".env.example"), /^FEATURE_JURISDICTION_IN=0$/m);
  assert.match(read("src/lib/jurisdiction-legal.ts"), /jurisdictionInEnabled\(\)/);
});

/* ---------------- placeholders block launch ---------------- */

test("placeholders block launch: every launch:true country has zero blockers", () => {
  for (const j of listJurisdictions()) {
    if (j.launch) assert.deepEqual(launchBlockers(j), [], `${j.code} is marked launch but has blockers`);
  }
});

test("placeholders block launch: India lists its TODO_OWNER fields and would fail if launch were flipped", () => {
  const fields = launchBlockers(INDIA).map((b) => b.field);
  for (const f of [
    "contractingEntity.legalName",
    "officers.grievance-officer.name",
    "officers.grievance-officer.email",
    "officers.grievance-officer.address",
    "officers.grievance-officer.phone",
    "draft",
    "childcareRegulation",
    "payments",
  ]) {
    assert.ok(fields.includes(f), f);
  }
  const flipped = { ...INDIA, launch: true };
  assert.notDeepEqual(launchBlockers(flipped), []);
  const go = INDIA.officers.find((o) => o.role === "grievance-officer");
  assert.equal(go.name, TODO_OWNER, "officer name is never invented");
  assert.equal(officerPublishable(go), false);
  assert.equal(LP.grievancePublishable("IN"), false);
});

test("placeholders never render: no India page model contains TODO_OWNER", () => {
  for (const doc of ["terms", "privacy", "grievance"]) {
    for (const loc of ["en", "hi", "ta"]) {
      const m = LP.legalPageModel({ country: "IN", doc, requestedLocale: loc });
      const all = LP.modelStrings(m).join("\n");
      assert.ok(!all.includes(TODO_OWNER), `${doc}/${loc}`);
    }
  }
  const privacy = LP.legalPageModel({ country: "IN", doc: "privacy", requestedLocale: "en" });
  assert.deepEqual(privacy.officerRows, [{ label: "Name", value: "To be published before launch" }]);
  assert.ok(!privacy.siblings.some((s) => s.kind === "grievance"), "no link to a closed grievance page");
});

/* ---------------- India pack content ---------------- */

test("India pack: every page carries the draft notice, EN and HI, other Indian languages fall back with a note", () => {
  for (const doc of ["terms", "privacy", "grievance"]) {
    const en = LP.legalPageModel({ country: "IN", doc, requestedLocale: "en" });
    const hi = LP.legalPageModel({ country: "IN", doc, requestedLocale: "hi" });
    const ta = LP.legalPageModel({ country: "IN", doc, requestedLocale: "ta" });
    assert.equal(en.draft, true);
    assert.equal(en.legalDoc.kicker, "Draft — requires review by Indian counsel before launch.");
    assert.equal(en.ui.draftBanner, "Draft — requires review by Indian counsel before launch.");
    assert.equal(hi.locale, "hi");
    assert.match(hi.legalDoc.title, /[ऀ-ॿ]/);
    assert.deepEqual(en.legalDoc.sections.map((s) => s.id), hi.legalDoc.sections.map((s) => s.id), `${doc} EN/HI section parity`);
    assert.equal(ta.locale, "en");
    assert.match(ta.fallbackNote, /Other Indian languages show the English text/);
  }
});

test("India privacy notice covers every DPDP point the owner asked for", () => {
  const ids = IN_PACK.docs["in.privacy"].en.sections.map((s) => s.id);
  for (const id of ["fiduciary", "collect", "purposes", "children", "rights", "withdraw", "breach", "retention", "transfer", "cookies"]) assert.ok(ids.includes(id), id);
  const text = JSON.stringify(IN_PACK.docs["in.privacy"].en);
  for (const needle of ["verifiable consent", "targeted ads", "Access", "Correction and erasure", "Grievance", "Nominate", "withdraw consent", "72 hours", "United States", "Data Protection Board"]) {
    assert.ok(text.includes(needle), needle);
  }
  const g = JSON.stringify(IN_PACK.docs["in.grievance"].en);
  assert.ok(g.includes(`${INDIA.officers[0].ackHours} hours`) && g.includes(`${INDIA.officers[0].resolveDays} days`), "grievance SLA text matches the registry");
});

/* ---------------- strict separation ---------------- */

const CA_MARKERS = /PIPEDA|CASL|LCAP|Manitoba|Qu[eé]bec|CWELCC|AGJEC|Privacy Commissioner|Commissariat|Commission d’accès|kidease\.ca|Winnipeg|CRA |Canada Revenue|\bCA\$|province/i;
const IN_MARKERS = /DPDP|Data Protection Board|Grievance Officer|India|भारत|INR|Razorpay|₹|crèche guidelines/;

function caStrings() {
  return ["terms", "privacy", "cookies"].flatMap((doc) => ["en", "fr"].flatMap((loc) => LP.modelStrings(LP.legalPageModel({ country: "CA", doc, requestedLocale: loc }))));
}
function inStrings() {
  return ["terms", "privacy", "grievance"].flatMap((doc) => ["en", "hi", "ta"].flatMap((loc) => LP.modelStrings(LP.legalPageModel({ country: "IN", doc, requestedLocale: loc }))));
}

test("separation: an India page never renders Canadian copy", () => {
  for (const s of inStrings()) assert.ok(!CA_MARKERS.test(s), `Canadian marker on an India page: ${s}`);
  const caSet = new Set(caStrings());
  for (const s of inStrings()) assert.ok(!caSet.has(s) || s.length < 25, `shared sentence: ${s}`);
});

test("separation: a Canada page never renders Indian copy", () => {
  for (const s of caStrings()) assert.ok(!IN_MARKERS.test(s), `Indian marker on a Canada page: ${s}`);
});

test("separation: the India pack imports nothing from Canadian copy", () => {
  const src = read("src/lib/jurisdictions/packs/in.ts");
  const imports = src.split("\n").filter((l) => /^import /.test(l));
  assert.ok(imports.every((l) => /^import type/.test(l)), imports.join("\n"));
  assert.doesNotMatch(src, /legal-copy-v2|sms-legal|company|casl/);
});

/* ---------------- market isolation ---------------- */

test("market: search shows one market, the switch or a typed place picks another", () => {
  const items = [{ id: 1 }, { id: 2, country: "IN" }, { id: 3, country: "CA" }];
  assert.deepEqual(M.scopeToMarket(items, "CA").map((i) => i.id), [1, 3]);
  assert.deepEqual(M.scopeToMarket(items, "IN").map((i) => i.id), [2]);
  assert.equal(M.isSingleMarket(items), false);
  assert.equal(M.isSingleMarket(M.scopeToMarket(items, "IN")), true);
  assert.deepEqual(M.searchMarket({ available: ON, userMarket: "CA", typedPlaceCountry: "IN" }), { market: "IN", source: "typed-place" });
  assert.deepEqual(M.searchMarket({ available: ON, userMarket: "IN", switchCountry: "CA", typedPlaceCountry: "IN" }), { market: "CA", source: "switch" });
  assert.deepEqual(M.searchMarket({ available: OFF, userMarket: "CA", typedPlaceCountry: "IN" }), { market: "CA", source: "user" });
  assert.equal(LP.marketUi("IN").marketChip, "Daycares in India");
  assert.equal(LP.marketUi("CA", "fr").marketChip, "Services de garde au Canada");
});

test("market: subsidy pills and checkout stay in their own country", () => {
  const mb = { province: "MB", name: "Little Stars", feeProgram: "mb-10-day", feeConfirmed: true };
  assert.equal(listingSubsidy({ ...mb, country: "IN" }), null);
  assert.equal(M.subsidyBadgeAllowed("cwelcc", "IN"), false);
  assert.equal(M.subsidyBadgeAllowed("cwelcc", "CA"), true);
  assert.equal(M.marketHasSubsidyBadges(null), true);
  assert.equal(M.checkoutAvailable("CA"), true);
  assert.equal(M.checkoutAvailable("IN"), false);
});

test("market: a daycare's market changes only by an admin, to its verified address country, with a reason", () => {
  const base = { current: "CA", next: "IN", verifiedAddressCountry: "IN", reason: "Moved operations to Pune, verified lease" };
  assert.equal(M.canChangeListingMarket({ ...base, actorRole: "owner" }).ok, false);
  assert.equal(M.canChangeListingMarket({ ...base, actorRole: "admin", verifiedAddressCountry: "CA" }).why, "address-mismatch");
  assert.equal(M.canChangeListingMarket({ ...base, actorRole: "admin", reason: "" }).why, "reason-required");
  assert.equal(M.canChangeListingMarket({ ...base, actorRole: "admin" }).ok, true);
  const sql = read("migrations/0241_jurisdiction_markets.sql");
  assert.match(sql, /add column if not exists country text not null default 'CA'/);
  assert.match(sql, /add column if not exists residence_country text/);
  assert.match(sql, /kidease\.market_change/);
  assert.ok(existsSync(new URL("../migrations/down/0241_jurisdiction_markets.sql", import.meta.url)));
});

test("market: messages follow the recipient's market (CASL for CA, DPDP for IN, nothing sent to IN before launch)", () => {
  const ca = M.messagingRules("CA");
  assert.deepEqual([ca.regime, ca.sendAllowed, ca.commercialNeedsExpressConsent], ["CASL", true, true]);
  assert.equal(M.messagingRules(null).market, "CA");
  const inr = M.messagingRules("IN");
  assert.deepEqual([inr.regime, inr.sendAllowed], ["DPDP", false]);
  const html = renderBrandedEmail({ locale: "en", market: "IN", preheader: "p", heading: "H", blocks: [] });
  assert.doesNotMatch(html, /Winnipeg|Manitoba/);
  assert.match(html, /\/legal\/in\/privacy/);
  assert.match(html, /Draft — requires review by Indian counsel/);
});

/* ---------------- children's data ---------------- */

test("childDataPolicy: Canada keeps today's coarse buckets; India turns off child analytics, tracking and ads near child data", () => {
  const ca = C.childDataPolicy(CANADA);
  const inp = C.childDataPolicy(INDIA);
  assert.deepEqual([ca.analyticsOnChildRecords, ca.coarseChildBuckets, ca.trackingOnChildSurfaces, ca.adSlotsNearChildData], [true, true, true, false]);
  assert.deepEqual([inp.analyticsOnChildRecords, inp.coarseChildBuckets, inp.trackingOnChildSurfaces, inp.adSlotsNearChildData, inp.targetedAdsToChildren], [false, false, false, false, false]);
  assert.equal(C.childDataPolicyFor("in").country, "IN");
  assert.equal(C.childDataPolicyFor(undefined).country, "CA");
});

test("childDataPolicy is wired into product events, session replay and sponsored slots", () => {
  const props = { source: "listing", child_count_bucket: "1-5", role: "parent" };
  assert.equal(sanitizeProductProperties("multi_child_search_run", props, { country: "IN" }), null);
  assert.equal(sanitizeProductProperties("enrolment_requested", { source: "listing" }, { country: "IN" }), null);
  assert.deepEqual(sanitizeProductProperties("search_performed", props, { country: "IN" }), { source: "listing", role: "parent" });
  assert.equal(sessionReplayEnabled({ childSurface: true, country: "IN", consent: "granted", env: { VITE_PUBLIC_POSTHOG_KEY: "phc_testkey123" } }), false);
  const env = { VITE_FEATURE_SPONSORED_LISTINGS: "true" };
  assert.equal(sponsoredSlotAllowed({ country: "IN", nearChildData: true, env }), false);
  assert.equal(sponsoredSlotAllowed({ country: "CA", nearChildData: true, env }), false);
  assert.equal(sponsoredSlotAllowed({ country: "IN", nearChildData: false, env }), true);
  assert.equal(sponsoredSlotAllowed({ country: "IN", nearChildData: false, env: {} }), false, "sponsored stays off unless its own flag is on");
  assert.equal(C.adSlotAllowed(C.childDataPolicy(INDIA), { nearChildData: false, audienceIsChild: true }), false);
});
