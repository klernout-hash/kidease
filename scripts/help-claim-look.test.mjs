import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { GUIDE_ARTICLES } from "../src/lib/first-run.ts";
import {
  HELP_ENTRIES,
  HELP_POPULAR,
  HELP_TOPICS,
  guideArticle,
  helpEntriesFor,
  helpEntry,
  searchHelpEntries,
} from "../src/lib/help-topics.ts";

/**
 * Help and Claim pages: the layouts Kyle approved on 3 Dec 2026 ("The listing, help and
 * claim drafts are now fully approved to ship live!"). These guards keep the approved
 * pieces, the rule that Help shows only answers the app already has, and every state
 * and safeguard of the claim flow.
 */
const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");
const LANGS = ["es", "de", "it", "zh", "yue", "pa", "tl", "ar"];
const NEW_KEYS = [
  "helpHeadline", "helpSub", "helpSearchPh", "helpChipAll", "helpChipParents", "helpChipDaycares", "helpPopular", "helpResults",
  "helpNoResults", "helpBrowse", "helpTopicFinding", "helpTopicFindingSub", "helpTopicTours", "helpTopicToursSub", "helpTopicFees",
  "helpTopicFeesSub", "helpTopicAccount", "helpTopicAccountSub", "helpTopicDaycares", "helpTopicDaycaresSub", "helpTopicSafety",
  "helpTopicSafetySub", "helpMoreWays", "helpTourTitle", "helpTourSub", "helpAskTitle", "helpAskSub", "helpStillTitle", "helpStillBody",
  "helpSendMessage", "helpContactsLead", "helpContactsLink", "claimSub", "claimHitCta", "claimResultsFor", "claimMissingSub",
  "claimHowTitle", "claimStep1", "claimStep1Body", "claimStep2", "claimStep2Body", "claimStep3", "claimStep3Body", "claimHandTitle",
  "claimHandBody", "claimHandCta",
];

test("every new line of wording exists in all ten languages", () => {
  const en = src("src/lib/copy-en.ts");
  const fr = src("src/lib/copy-fr.ts");
  for (const key of NEW_KEYS) {
    assert.match(en, new RegExp(`^ {4}${key}: "`, "m"), `en ${key}`);
    assert.match(fr, new RegExp(`^ {4}${key}: "`, "m"), `fr ${key}`);
  }
  for (const lang of LANGS) {
    const pack = JSON.parse(src(`src/lib/i18n/${lang}.json`));
    for (const key of NEW_KEYS) {
      assert.equal(typeof pack[key], "string", `${lang} ${key}`);
      assert.ok(pack[key].trim().length > 0, `${lang} ${key}`);
    }
    assert.match(pack.claimResultsFor, /\{q\}/, `${lang} keeps the search words`);
  }
  assert.match(en, /helpHeadline: "How can we help\?"/);
  assert.match(en, /claimSub: "Free, and it takes a few minutes\."/);
  assert.match(en, /claimStep1: "Find your centre"/);
  assert.match(en, /claimStep2: "Upload your licence"/);
  assert.match(en, /claimStep3: "We check it"/);
  // No fee figure and no minute count is promised in the new wording.
  for (const key of NEW_KEYS) {
    const line = en.split("\n").find((row) => row.startsWith(`    ${key}: `)) ?? "";
    assert.doesNotMatch(line, /\$\s?\d|\d+\s?(?:min|minute)/i, key);
  }
});

test("Help questions are answers the app already has, sorted into the six topics", () => {
  assert.deepEqual(HELP_TOPICS.map((topic) => topic.id), ["finding", "tours", "fees", "account", "daycares", "safety"]);
  assert.deepEqual([...HELP_POPULAR], ["search-city", "request-tour", "save-centre", "waitlists", "faq-7", "faq-4"]);
  for (const id of HELP_POPULAR) assert.ok(helpEntry(id), id);
  const en = src("src/lib/copy-en.ts");
  const ids = new Set();
  for (const entry of HELP_ENTRIES) {
    assert.equal(ids.has(entry.id), false, `${entry.id} listed once`);
    ids.add(entry.id);
    if (entry.kind === "guide") assert.ok(guideArticle(entry.guideId), entry.guideId);
    if (entry.kind === "faq") {
      assert.match(en, new RegExp(`^ {4}${entry.q}: `, "m"));
      assert.match(en, new RegExp(`^ {4}${entry.a}:`, "m"));
    }
    if (entry.kind === "place") {
      assert.match(en, new RegExp(`^ {4}${entry.q}: `, "m"));
      assert.match(en, new RegExp(`^ {4}${entry.label}: `, "m"));
    }
  }
  // Every guide article is reachable from the page, and every topic opens something.
  for (const article of GUIDE_ARTICLES) assert.ok(HELP_ENTRIES.some((entry) => entry.kind === "guide" && entry.guideId === article.id), article.id);
  for (const topic of HELP_TOPICS) assert.ok(helpEntriesFor({ topic: topic.id }).length > 0, topic.id);
  assert.ok(helpEntriesFor({ audience: "provider" }).every((entry) => entry.topic === "daycares"));
});

test("Help search matches the reader's words, both guide languages, and the audience chip", () => {
  const text = (entry) => entry.id;
  assert.equal(searchHelpEntries("", undefined, text).length, HELP_ENTRIES.length);
  assert.ok(searchHelpEntries("visite", "parent", text).some((entry) => entry.id === "request-tour"));
  assert.ok(searchHelpEntries("payout", "provider", text).some((entry) => entry.id === "provider-payouts"));
  assert.equal(searchHelpEntries("payout", "parent", text).length, 0);
  assert.ok(searchHelpEntries("subsidies", undefined, () => "How do child care subsidies work").length > 0);
  assert.equal(searchHelpEntries("zzzz-nope", undefined, text).length, 0);
});

test("Help page keeps the approved pieces and every safeguard", () => {
  const help = src("src/routes/help.tsx");
  for (const key of ["helpHeadline", "helpSub", "helpSearchPh", "helpPopular", "helpBrowse", "helpMoreWays", "helpStillTitle", "helpSendMessage", "helpContactsLink", "reportSafetyConcern"]) {
    assert.match(help, new RegExp(`"${key}"`), key);
  }
  for (const mark of ["help-page", "help-guide-search", "help-article", "help-topic", "help-topic-panel", "replay-welcome", "help-ask", "help-message-open", "help-thanks", "help-error", "help-report", "safety-contact"]) {
    assert.match(help, new RegExp(`data-ke="${mark}"`), mark);
  }
  assert.match(help, /data-ke=\{`help-audience-\$\{id\}`\}/);
  // The message form is the same one: name, email, message, the Turnstile check and the same server call.
  assert.match(help, /submitPublicMessage\(\{/);
  assert.match(help, /<TurnstileField onToken=\{onToken\} resetSignal=\{resetSignal\} onRequired=\{onRequired\} \/>/);
  assert.match(help, /turnstileRequired && !challenge/);
  assert.match(help, /autoComplete="name"/);
  // The tour and the helper show only when their own switches are on; this page does not turn them on.
  assert.match(help, /firstRun === true \|\| helperOn/);
  assert.match(help, /useAiFeatureFlag\(AI_FLAGS\.parentHelper\)/);
  assert.doesNotMatch(help, /FEATURE_FIRST_RUN_ONBOARDING/);
  // The safety text keeps every part: review line, both addresses and the mailing address.
  for (const part of ["text.helpTitle", "text.helpLead", "text.helpReview", "SUPPORT_INBOX_EMAIL", "PRIVACY_CONTACT_EMAIL", "companyAddress("]) {
    assert.ok(help.includes(part), part);
  }
  assert.doesNotMatch(help, /FeelBanner/);
});

test("Claim page keeps the approved pieces, every state and every safeguard", () => {
  const claim = src("src/routes/claim.tsx");
  for (const key of ["claimFindTitle", "claimSub", "claimSearchPh", "claimFindLead", "claimResultsFor", "claimHitCta", "alreadyClaimed", "claimMissing", "claimMissingSub", "listCentre", "claimHowTitle", "partnerPerksTitle", "claimHandTitle", "claimHandBody", "claimHandCta"]) {
    assert.match(claim, new RegExp(`"${key}"`), key);
  }
  assert.match(claim, /\["perkPage", "perkNear", "perkSpots", "perkChat", "perkMobile", "perkGrow"\] as const/);
  for (const mark of ["claim-page", "claim-paused", "claim-find", "claim-hits", "claim-lookup-error", "claim-selected", "claim-selected-miss", "claim-missing", "claim-why-steps", "claim-perks", "enroll-license-file"]) {
    assert.match(claim, new RegExp(`data-ke="${mark}"`), mark);
  }
  // The search box and its results stay siblings in one container (the onboarding check reads them that way).
  const top = claim.slice(claim.indexOf('className="ke-claim-top"'), claim.indexOf('data-ke="claim-selected"'));
  assert.match(top, /data-ke="claim-find"[\s\S]*<ul aria-busy=\{lookupBusy\} className="ke-claim-hits"/);
  assert.doesNotMatch(top.slice(top.indexOf('data-ke="claim-find"'), top.indexOf("<ul aria-busy")), /<div/);
  // States: loading, error with retry, no match, already claimed, paused, upload too big, sent.
  assert.match(claim, /lookupBusy \? \(/);
  assert.match(claim, /setLookupRetry\(\(attempt\) => attempt \+ 1\)/);
  assert.match(claim, /t\("claimNoMatch"\)/);
  assert.match(claim, /h\.claimed \? \(/);
  assert.match(claim, /<RuntimePaused id="claimListing" \/>/);
  assert.match(claim, /uploadClaimDocTooBig/);
  assert.match(claim, /confirmAction\(t, "applicationSubmitted"\)/);
  // Safeguards: sign-in before a claim starts, the code and licence wizard, Turnstile on both forms.
  assert.match(claim, /<ClaimVerifyWizard/);
  assert.match(claim, /challenge=\{<TurnstileField onToken=\{claimChallenge\.onToken\} \/>\}/);
  assert.match(claim, /<TurnstileField onToken=\{enrollChallenge\.onToken\} \/>/);
  assert.match(claim, /turnstileToken: enrollChallenge\.token/);
  assert.match(claim, /accept="application\/pdf,image\/jpeg,image\/png,image\/webp"/);
  assert.match(claim, /<details id="enroll"/);
});

test("the look is two marked blocks, before the clean look, light paper only", () => {
  const css = src("src/styles.css");
  const helpStart = css.indexOf("/* ke-help-look:start");
  const helpEnd = css.indexOf("/* ke-help-look:end */");
  const claimStart = css.indexOf("/* ke-claim-look:start");
  const claimEnd = css.indexOf("/* ke-claim-look:end */");
  const clean = css.indexOf("Clean look. Every rule below");
  assert.ok(helpStart > 0 && helpEnd > helpStart && claimStart > helpEnd && claimEnd > claimStart && clean > claimEnd);
  const block = css.slice(helpStart, claimEnd);
  // The white paper applies in the light theme only; dark keeps its own colours.
  assert.match(block, /html\[data-desk="1"\]:not\(\[data-resolved-theme="dark"\]\):not\(\[data-theme="dark"\]\):has\(:is\(\[data-ke="help-page"\], \[data-ke="claim-page"\], \[data-ke="claim-paused"\]\)\) \{\n {2}--color-bg: #ffffff;/);
  assert.match(block, /--font-sans: -apple-system, "SF Pro Text", "Segoe UI", Roboto, "Helvetica Neue", Arial, sans-serif;/);
  assert.match(block, /word-spacing: normal;/);
  assert.match(block, /\.ke-nl-card \{[^}]*border-radius: 24px;[^}]*box-shadow: 0 2px 12px rgb\(0 0 0 \/ 0\.08\);/);
  assert.match(block, /\.ke-nl-pill \{[^}]*height: 56px;/);
  assert.match(block, /\.ke-nl-center \.ke-nl-pill \{[^}]*height: 66px;/);
  assert.match(block, /\.ke-nl-chip \{[^}]*height: 44px;/);
  assert.match(block, /\.ke-nl-h2 \{[^}]*font-size: 22px !important;/);
  assert.match(block, /\.ke-nl-btn \{[^}]*height: 48px;/);
  assert.match(block, /\.ke-nl-safety \{[^}]*background: #fdecec;[^}]*color: #a11919;/);
  // Every rule is scoped to these two pages.
  for (const rule of block.split("}\n")) {
    const comment = rule.lastIndexOf("*/");
    const parts = rule.slice(comment === -1 ? 0 : comment + 2).split("{").map((part) => part.trim());
    // Inside "@media (...) {" the selector is the second part.
    const head = parts[0].startsWith("@media") ? parts[1] : parts[0];
    if (!head || head.startsWith("/*")) continue;
    assert.match(head, /help-page|claim-page/, head.slice(0, 80));
  }
});
