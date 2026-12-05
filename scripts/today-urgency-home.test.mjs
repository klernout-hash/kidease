import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  DAYCARE_PRIMARY_NAV_IDS,
  PARENT_PRIMARY_NAV_IDS,
  visibleDeskGroups,
  visibleDeskNav,
  visiblePrimaryDeskNav,
  visibleSecondaryDeskNav,
  providerNavSearch,
} from "../src/lib/desk-nav.ts";
import { PROVIDER_TAB_KEYS } from "../src/lib/desks.ts";
import {
  collectPendingTourRows,
  collectUnreadMessageRows,
  collectConfirmedTodayRows,
  formatSlaCountdown,
  isConfirmedTourToday,
  todayEmptyTruth,
  tourSlaRemainingMs,
  TODAY_TOUR_SLA_HOURS,
} from "../src/lib/today-sla.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");

function src(rel) {
  return readFileSync(join(root, rel), "utf8");
}

const now = Date.parse("2026-09-13T15:00:00.000Z");

test("daycare phone tabs are Today, Requests, Listings, Messages, Account", () => {
  assert.deepEqual([...DAYCARE_PRIMARY_NAV_IDS], ["today", "requests", "listings", "messages", "account"]);
  const primary = visiblePrimaryDeskNav("daycare", {
    providerSubscriptions: true,
    showPayCtas: true,
    centreOwner: true,
  }).map((i) => i.id);
  assert.deepEqual(primary, ["today", "requests", "listings", "messages", "account"]);
  assert.equal(primary.length <= 5, true);
  const secondary = visibleSecondaryDeskNav("daycare", {
    providerSubscriptions: true,
    showPayCtas: true,
    centreOwner: true,
    subscriptionsEnabled: true,
  }).map((i) => i.id);
  assert.equal(secondary.includes("tours"), true);
  assert.equal(secondary.includes("requests"), false);
  assert.equal(secondary.includes("employees"), true);
  assert.equal(secondary.includes("screening"), true);
  assert.equal(secondary.includes("money"), true);
  assert.equal(secondary.includes("licence"), true);
  assert.equal(secondary.includes("contract"), true);
  assert.equal(secondary.includes("promote"), false);
  assert.equal(secondary.includes("subscription"), false);
  assert.equal(secondary.includes("post-job"), true);
  assert.equal(secondary.includes("claim"), true);
  assert.equal(secondary.includes("add"), true);
  assert.equal(secondary.includes("account"), false);
  assert.equal(secondary.includes("today"), false);
  assert.equal(secondary.includes("messages"), false);
  const requests = visibleDeskNav("daycare").find((i) => i.id === "requests");
  assert.equal(requests?.label, "Requests");
  assert.equal(visibleDeskNav("daycare").find((i) => i.id === "money")?.label, "Earnings");
  assert.equal(providerNavSearch("today").desk, "today");
  assert.equal(providerNavSearch("requests").desk, "requests");
  assert.equal(PROVIDER_TAB_KEYS.includes("today"), true);
});

test("parent phone tabs are Search, Saved, Requests, Messages, Account", () => {
  assert.deepEqual([...PARENT_PRIMARY_NAV_IDS], ["search", "saved", "bookings", "messages", "account"]);
  const parent = visiblePrimaryDeskNav("parent").map((i) => i.id);
  assert.deepEqual(parent, ["search", "saved", "bookings", "messages", "account"]);
  const secondary = visibleSecondaryDeskNav("parent", { subscriptionsEnabled: true }).map((i) => i.id);
  assert.equal(secondary.includes("explore"), true);
  assert.equal(secondary.includes("care"), true);
  assert.equal(secondary.includes("children"), true);
  assert.equal(secondary.includes("waitlists"), true);
  assert.equal(secondary.includes("payments"), true);
  assert.equal(secondary.includes("upgrade"), true);
  assert.equal(visibleSecondaryDeskNav("parent").some((item) => item.id === "upgrade"), false);
  assert.equal(secondary.includes("delete"), true);
  const accountGroup = visibleDeskGroups("parent", visibleDeskNav("parent", { subscriptionsEnabled: true })).find((row) => row.group.id === "account");
  assert.deepEqual(accountGroup?.items.map((item) => item.id), ["profile", "appearance", "upgrade"]);
  const settingsGroup = visibleDeskGroups("parent", visibleDeskNav("parent", { subscriptionsEnabled: true })).find((row) => row.group.id === "settings");
  assert.equal(settingsGroup?.items.at(-1)?.id, "delete");
  const hiddenAccount = visibleDeskGroups("parent", visibleDeskNav("parent")).find((row) => row.group.id === "account");
  assert.equal(hiddenAccount?.items.some((item) => item.id === "upgrade"), false);
  assert.equal(secondary.includes("search"), false);
  assert.equal(secondary.includes("bookings"), false);
  assert.equal(secondary.includes("account"), false);
  const admin = visiblePrimaryDeskNav("admin").map((i) => i.id);
  assert.equal(admin.includes("queue"), true);
  assert.equal(admin.includes("daycares"), true);
  assert.equal(admin.includes("email-health"), true);
  assert.equal(visibleSecondaryDeskNav("admin").length, 0);
});

test("Today rows order tours, unread, then confirmed today and hide secrets", () => {
  const created = new Date(now - 2 * 60 * 60 * 1000).toISOString();
  const tours = [
    {
      id: "t1",
      conversationId: "c1",
      daycareId: "d1",
      daycareName: "Bonnie",
      daycareSlug: "bonnie",
      childId: null,
      childName: null,
      parentName: "Alex",
      preferredTimes: [{ date: "2026-09-20", time: "10:00" }],
      parentNote: "peanut allergy secret",
      status: "pending",
      centreNote: null,
      createdAt: created,
      respondedAt: null,
    },
    {
      id: "t2",
      conversationId: "c2",
      daycareId: "d1",
      daycareName: "Bonnie",
      daycareSlug: "bonnie",
      childId: null,
      childName: null,
      parentName: "Sam",
      preferredTimes: [{ date: "2026-09-13", time: "16:00" }],
      parentNote: null,
      status: "accepted",
      centreNote: null,
      createdAt: created,
      respondedAt: created,
    },
  ];
  const pending = collectPendingTourRows(tours, "Parent", now);
  const unread = collectUnreadMessageRows(
    [{ id: "c3", daycareName: "Jordan", unread: true, lastAt: new Date(now - 1000).toISOString() }],
    "Parent",
  );
  const confirmed = collectConfirmedTodayRows(tours, "Parent", now);
  const rows = [...pending, ...unread, ...confirmed];
  assert.equal(rows[0]?.kind, "tour_request");
  assert.equal(rows[0]?.canDecide, true);
  assert.equal(rows.some((r) => r.kind === "unread"), true);
  assert.equal(rows.some((r) => r.kind === "confirmed_tour"), true);
  assert.doesNotMatch(JSON.stringify(rows), /peanut allergy/);
  assert.equal(isConfirmedTourToday({ status: "accepted", preferredTimes: [{ date: "2026-09-13", time: "16:00" }] }, now), true);
  assert.match(src("src/lib/today-urgency.ts"), /collectActionRequired/);
  assert.match(src("src/lib/today-urgency.ts"), /detail: "verified"/);
});

test("SLA countdown uses 48h and empty truth never says no leads", () => {
  const created = new Date(now - 47 * 60 * 60 * 1000).toISOString();
  const remaining = tourSlaRemainingMs(created, now);
  const sla = formatSlaCountdown(remaining);
  assert.equal(TODAY_TOUR_SLA_HOURS, 48);
  assert.equal(sla.overdue, false);
  assert.equal(sla.hours, 1);
  const overdue = formatSlaCountdown(tourSlaRemainingMs(new Date(now - 50 * 60 * 60 * 1000).toISOString(), now));
  assert.equal(overdue.overdue, true);
  const empty = todayEmptyTruth({
    rows: [],
    tours: [],
    leads: [{ status: "requested" }],
    now,
  });
  assert.equal(empty?.kind, "all_set");
  assert.deepEqual(empty?.href, { to: "/provider", search: { desk: "requests" } });
  assert.doesNotMatch(JSON.stringify(empty), /no leads|leadNoCentre/i);
});

test("provider default desk is Today and clutter stays off that path", () => {
  const provider = src("src/routes/provider.tsx");
  const home = src("src/components/today-urgency-home.tsx");
  const shell = src("src/components/desk-shell.tsx");
  assert.match(provider, /DEFAULT_DESK: DaycareDesk = "today"/);
  assert.match(provider, /providerDeskFromQuery\(search\.desk, searchStr\)/);
  assert.match(provider, /TodayUrgencyHome/);
  assert.match(provider, /desk === "today"/);
  assert.match(provider, /desk !== "today"/);
  assert.match(home, /todayAllSet/);
  assert.match(home, /collectActionRequired/);
  assert.match(home, /actionRequired \? null : todayEmptyTruth/);
  assert.match(home, /SetupProgress/);
  assert.match(home, /acceptTour/);
  assert.match(home, /todayProposeTime/);
  assert.match(home, /declineTour/);
  assert.match(home, /DailyCareDesk/);
  assert.doesNotMatch(home, /Promote|Subscription|Claim a centre|FreePageExplainer|DirectorNudge|VacancyConfirm|ProviderPlanBanner|first-run|modal|QualityIssuesPanel|Superhost/);
  assert.match(shell, /DeskMenuProvider/);
  assert.match(src("src/lib/desk-nav.ts"), /visiblePrimaryDeskNav/);
  assert.match(src("src/components/app-tab-bar.tsx"), /active \? "text-primary" : "text-muted"/);
  // Active desk nav is a filled pill, not an underline. `no-underline` is required
  // so Messages deep-links (`<a>`) do not render as text links.
  assert.doesNotMatch(shell, /(?<!no-)underline/);
  const todayBlock = provider.slice(provider.indexOf('desk === "today"'), provider.indexOf('desk === "requests"'));
  assert.doesNotMatch(todayBlock, /DirectorNudgeQueue|VacancyConfirmLoop|FreePageExplainer|ProviderPlanBanner|CompletenessChecklist|DemandCues|DirectorProStrip/);
  assert.match(provider, /desk === "listings"[\s\S]*DirectorNudgeQueue/);
  assert.match(provider, /desk === "listings"[\s\S]*VacancyConfirmLoop/);
  assert.match(provider, /CompletenessChecklist/);
  assert.match(src("src/components/provider-listing-forms.tsx"), /disabled=\{!dirty/);
});

test("Sprint 1 does not rewrite public, parent, or admin IA", () => {
  const index = src("src/routes/index.tsx");
  const parent = src("src/components/parent-desk.tsx");
  const admin = (src("src/routes/admin.tsx") + "\n" + src("src/components/admin-desk-page.tsx"));
  assert.doesNotMatch(index, /homeLandPath/);
  assert.doesNotMatch(index, /TodayUrgencyHome|desk === "today"/);
  assert.doesNotMatch(parent, /TodayUrgencyHome/);
  assert.doesNotMatch(admin, /TodayUrgencyHome/);
  assert.match(src("src/lib/desk-nav.ts"), /id: "explore"/);
  assert.match(src("src/lib/desk-nav.ts"), /id: "queue"/);
});
