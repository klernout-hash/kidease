import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { GHOST_LISTING } from "../src/lib/ghost-listing.ts";
import { isAdminOnlyListing, staffQueueRows } from "../src/lib/listing-visibility.ts";
import { accountSearch, highlightDesk, isDeskNeutralPath } from "../src/lib/desks.ts";
import { inboxViewForDesk, resolveInboxView } from "../src/lib/inbox-view.ts";
import { adapterStatusHint, adapterStatusLabel } from "../src/lib/province-registry.ts";
import { CHAT_SCAFFOLD_EMPTY, CHAT_SCAFFOLD_MESSAGE } from "../src/lib/chat-scaffold.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

test("Guest: live vs all counts, empty-search lead, and listing login handoff", () => {
  const search = src("src/routes/search.tsx");
  assert.match(search, /exploreBrowseHint/);
  assert.match(search, /searchLicensedCount/);
  assert.match(src("src/components/listing-more-actions.tsx"), /bottom-full/);
  assert.match(src("src/components/listing-hero-gallery.tsx"), /<RouteBack placement="app" marker="listing-back"/);
  assert.match(src("src/components/history-back.tsx"), /history\.back/);
  assert.match(src("src/components/care-ops-panel.tsx"), /careRoomsEmpty/);
  assert.match(src("src/routes/claim.tsx"), /sendClaimRequest/);
  assert.match(src("src/styles.css"), /\.ke-listing-hero \{\s*width: 100%/);
  assert.match(src("src/styles.css"), /\.ke-listing-hero\[data-empty="true"\] \{\s*width: 100%;\s*aspect-ratio: 16 \/ 9;/);
  assert.doesNotMatch(src("src/styles.css"), /ke-listing-hero\[data-empty="true"\][\s\S]{0,80}aspect-ratio: 2 \/ 1/);
  assert.match(src("src/components/listing-parent-pack.tsx"), /aria-current=\{active === id \? "true"/);
  assert.match(src("src/components/explore-filter-bar.tsx"), /arrows=\{false\}/);
  assert.match(src("src/routes/provider.tsx"), /enquiriesEmptyTitle/);
  assert.match((src("src/lib/copy-en.ts") + src("src/lib/copy-fr.ts")), /proWhyTitle: "Get more families with Pro"/);
  assert.match(search, /data-ke="search-result-list"/);
  assert.match(search, /areaPresence\(catalog\)/);
  assert.match(search, /parentSignupSearch\(localePath\("\/search", locale\), "alerts"\)/);
  const listing = src("src/routes/daycare.$slug.tsx");
  assert.match(listing, /ownEdit \? <CompletenessBanner/);
  assert.match(listing, /ask === "tour"/);
  assert.match(listing, /setTourOpen\(true\)/);
  assert.match(listing, /ListingTourTimes/);
  assert.doesNotMatch(listing, /goLogin\("needSignInTour"/);
  assert.match(listing, /const primaryAction = tourReady \? onTour : onInfo/);
  assert.match(listing, /data-ke="listing-next-step-lead"/);
  // Softer copy, still no promise of a reply.
  assert.match(listing, /The centre replies when it can\./);
  assert.match(listing, /Le centre vous répond dès qu’il le peut\./);
  assert.doesNotMatch(listing, /will reply|reply is guaranteed|guaranteed reply/i);
  const tourAction = listing.slice(listing.indexOf("function onTour()"), listing.indexOf("function onMessage()"));
  assert.doesNotMatch(tourAction, /goLogin|if \(!user\)/);
  const login = src("src/routes/login.tsx");
  assert.match(login, /loginLeadListing/);
  assert.match(login, /loginLeadSearchSave/);
  const copy = (src("src/lib/copy-en.ts") + src("src/lib/copy-fr.ts"));
  assert.match(copy, /noLiveResultsLead:/);
  assert.match(copy, /guestSignInReturn:/);
});

test("Parent: request empty copy, inbox subtitle, and search ↔ child wayfinding", () => {
  const parent = src("src/components/parent-desk.tsx");
  assert.match(src("src/components/parent-requests.tsx"), /title=\{t\("noRequests"\)\} body=\{t\("noRequestsLead"\)\}/);
  assert.match(parent, /sendChildProfile/);
  const inbox = src("src/components/inbox-list.tsx");
  assert.match(inbox, /inboxHasThreads/);
  assert.doesNotMatch(inbox, /items && items.length \? <p className="mt-2 text-sm text-muted">\{t\("noInboxLead"\)\}/);
  const search = src("src/routes/search.tsx");
  assert.match(search, /changeLocation/);
  assert.match(search, /parentSignupSearch\(localePath\("\/search", locale\), "alerts"\)/);
  assert.match((src("src/lib/copy-en.ts") + src("src/lib/copy-fr.ts")), /wayfindChildProfile/);
  const card = src("src/components/child-care-card.tsx");
  assert.match(card, /tab: "children"/);
  const rails = src("src/components/parent-desk-rails.tsx");
  assert.match(rails, /parentRailsEmptyLead/);
});

test("Daycare P1: Messages opens a centre inbox, not Messages with centres", () => {
  const nav = src("src/lib/desk-nav.ts");
  assert.match(nav, /view: "centre"/);
  assert.match(nav, /view: "family"/);
  assert.match(nav, /desk: "director"/);
  assert.match(nav, /desk: "parent"/);
  assert.match(nav, /desk: "admin"/);
  assert.match(nav, /Parent inquiries \+ tours/);
  const inbox = src("src/lib/server/inbox.ts");
  assert.match(inbox, /view === "centre"/);
  const list = src("src/components/inbox-list.tsx");
  assert.match(list, /inboxCentreTitle/);
  assert.match(list, /noInboxCentre/);
  assert.match(list, /DeskShell/);
  assert.match(list, /desk="daycare"/);
  assert.equal(resolveInboxView({ search: "centre" }), "centre");
  assert.equal(resolveInboxView({ sticky: "provider" }), "centre");
  assert.equal(resolveInboxView({ search: "family", sticky: "provider" }), "family");
  assert.equal(resolveInboxView({}), "family");
  assert.equal(inboxViewForDesk("provider"), "centre");
  assert.equal(inboxViewForDesk("parent"), "family");
  assert.equal(inboxViewForDesk("admin"), "family");
});

test("Daycare P2: Account stays on Daycare pill; unclaimed desk is guided onboarding", () => {
  const desks = src("src/lib/desks.ts");
  assert.match(desks, /isDeskNeutralPath/);
  assert.match(desks, /highlightDesk/);
  assert.doesNotMatch(desks, /\["\/account", "parent"\]/);
  assert.equal(isDeskNeutralPath("/account"), true);
  assert.equal(isDeskNeutralPath("/inbox"), true);
  assert.equal(highlightDesk("/account", "provider"), "provider");
  assert.equal(highlightDesk("/account", "parent", "provider"), "provider");
  assert.equal(highlightDesk("/provider", "parent"), "provider");
  assert.deepEqual(accountSearch("provider"), { tab: "profile", desk: "director" });
  const switcher = src("src/components/desk-switcher.tsx");
  assert.match(switcher, /highlightDesk/);
  assert.doesNotMatch(switcher, /inboxSearch/);
  const account = src("src/routes/account.tsx");
  assert.match(account, /accountBackDaycare/);
  assert.match(account, /accountBackAdmin/);
  assert.match(account, /AccountDeskFrame/);
  assert.match(account, /desk="daycare"/);
  assert.doesNotMatch(account, /<ParentDesk/);
  const provider = src("src/routes/provider.tsx");
  assert.match(provider, /ProviderOnboarding/);
  assert.match(provider, /providerOnboardingClaim/);
  assert.match(provider, /data-ke="list-missing-centre"/);
  assert.match(provider, /deskListings.length === 0 && centreOwner/);
  assert.doesNotMatch(provider, /providerListNewHide/);
});

test("Admin P1: QA fixtures are opt-in on staff queues", () => {
  const live = { id: "mb-1", slug: "bonnie-bairns", name: "Bonnie Bairns" };
  const hidden = staffQueueRows([GHOST_LISTING, live, { name: "TEST Extra Claim Lab" }], false);
  assert.deepEqual(
    hidden.map((r) => r.slug || r.name),
    ["bonnie-bairns"],
  );
  assert.equal(staffQueueRows([GHOST_LISTING, live], true).length, 2);
  assert.equal(isAdminOnlyListing(GHOST_LISTING), true);
  const admin = (src("src/routes/admin.tsx") + "\n" + src("src/components/admin-desk-page.tsx"));
  assert.match(admin, /staffQueueRows/);
  assert.match(admin, /showQaFixtures/);
  assert.match(admin, /Show QA fixtures/);
});

test("Admin: registry stub labels and chat/activity guidance", () => {
  assert.match(adapterStatusLabel("stub"), /Adapter stub/);
  assert.match(adapterStatusLabel("stub"), /manual review/i);
  assert.match(adapterStatusLabel("manual"), /Manual review/);
  assert.match(adapterStatusLabel("manual"), /no live adapter/i);
  assert.match(adapterStatusLabel("adapter_ready"), /not a live scrape/i);
  assert.match(adapterStatusHint("stub"), /No live government scrape/);
  assert.match(adapterStatusHint("manual"), /Fail closed/);
  const trust = src("src/components/admin-trust.tsx");
  assert.match(trust, /adapterStatusHint/);
  assert.match(trust, /check the official registry before approving a claim/);
  assert.match(trust, /In Manitoba, KidEase can compare a licence with its saved catalogue/);
  assert.match(CHAT_SCAFFOLD_MESSAGE, /not a chat product/i);
  assert.match(CHAT_SCAFFOLD_EMPTY, /\/inbox/);
  const activity = (src("src/routes/admin.tsx") + "\n" + src("src/components/admin-desk-page.tsx"));
  assert.match(activity, /No platform events yet/);
  assert.match(activity, /Waiting on you/);
});
