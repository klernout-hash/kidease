/**
 * Admin > Demo workspace: rules, the data set, and the guards that keep demo
 * rows off public surfaces and out of real inboxes, phones, the CRM and analytics.
 *
 * Run: node --experimental-strip-types --no-warnings --test scripts/demo-workspace.test.mjs
 */
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  DEMO_ACCOUNTS,
  buildDemoPlan,
  checkDemoMarkEmail,
  isDemoRowId,
  isDemoWorkspaceEmail,
  localDay,
  spotOfferExpiry,
} from "../src/lib/demo-workspace.ts";
import {
  hideListingFromPublicPage,
  isExactSlugDemoListing,
  isPublicListing,
  listingVisibilityInputFromDb,
  providerDeskListingVisible,
} from "../src/lib/listing-visibility.ts";
import { listingSubsidy } from "../src/lib/fee-program.ts";
import { publicSitemapSlugs } from "../src/lib/sitemap.ts";
import { defaultControls } from "../src/lib/outbound-controls.ts";
import { blockedMessage, createOutboundGate } from "../src/lib/outbound-gate-core.ts";
import { runLeadPush } from "../src/lib/ghl-lead-push.ts";
import { postGhlFormLead } from "../src/lib/ghl-form-lead.ts";
import { postGhlSignupIntake } from "../src/lib/ghl-intake.ts";
import { isInternalQaTraffic } from "../src/lib/internal-qa.ts";
import { DESK_GROUPS, DESK_NAV } from "../src/lib/desk-nav.ts";
import { en } from "../src/lib/copy-en.ts";
import { fr } from "../src/lib/copy-fr.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (path) => readFileSync(join(root, path), "utf8");

const USERS = { owner: "u-owner", staff: "u-staff", parent: "u-parent" };
const TOKEN = "0123456789abcdef0123";
// Monday 7 December 2026, 9:30 a.m. in Winnipeg (the client demo day).
const NOW = new Date("2026-12-07T15:30:00Z");
const plan = buildDemoPlan({ now: NOW, token: TOKEN, users: USERS, claimCode: "123456" });
const rowsOf = (table) => plan.rows.filter((row) => row.table === table).map((row) => row.values);
const winnipeg = (iso) =>
  new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Winnipeg",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).format(new Date(iso));

test("only @kidease.ca mailboxes can be marked, never Kyle's admin mailbox", () => {
  assert.deepEqual(checkDemoMarkEmail(" Demo-Parent@KidEase.ca "), { ok: true, email: "demo-parent@kidease.ca" });
  assert.deepEqual(checkDemoMarkEmail("maya@gmail.com"), { ok: false, code: "domain" });
  assert.deepEqual(checkDemoMarkEmail("demo@kidease.ca.evil.com"), { ok: false, code: "domain" });
  assert.deepEqual(checkDemoMarkEmail("demo@notkidease.ca"), { ok: false, code: "domain" });
  assert.deepEqual(checkDemoMarkEmail("kyle@kidease.ca"), { ok: false, code: "operator" });
  assert.deepEqual(checkDemoMarkEmail("@kidease.ca"), { ok: false, code: "email" });
  for (const role of ["owner", "staff", "parent"]) assert.equal(isDemoWorkspaceEmail(DEMO_ACCOUNTS[role].email), true);
  assert.equal(isDemoWorkspaceEmail("demo-parent@gmail.com"), false);
  assert.equal(isDemoWorkspaceEmail("kyle@kidease.ca"), false);
});

test("every plan row is demo: demo ids, demo accounts, demo centres only", () => {
  const centres = new Set([plan.centre.id, plan.claimCentre.id]);
  const users = new Set(Object.values(USERS));
  assert.equal(plan.centre.is_demo, 1);
  assert.equal(plan.claimCentre.is_demo, 1);
  for (const { table, values } of plan.rows) {
    if ("id" in values) assert.ok(isDemoRowId(values.id) || String(values.id).startsWith("ab_demo-ws-"), `${table} id ${values.id}`);
    if ("daycare_id" in values) assert.ok(centres.has(values.daycare_id), `${table} centre`);
    for (const col of ["user_id", "parent_user_id", "reporter_user_id", "author_user_id", "staff_user_id", "responded_by", "created_by", "invited_by", "recorded_by", "updated_by"]) {
      if (values[col] != null && col in values) assert.ok(users.has(values[col]), `${table}.${col}`);
    }
    for (const col of ["stripe_checkout_session_id", "stripe_payment_intent_id", "stripe_invoice_id", "stripe_charge_id"]) {
      assert.equal(col in values, false, `${table} must not carry ${col}`);
    }
  }
  const flagged = ["children", "bookings", "conversations", "messages", "tour_requests", "lead_requests", "daycare_waitlist", "spot_offers", "invoices", "payments", "daily_journals", "attendance", "child_check_events", "absence_reports", "listing_claims", "safety_reports", "reviews", "centre_members", "ece_certificates"];
  for (const table of flagged) {
    const rows = rowsOf(table);
    assert.ok(rows.length > 0, `${table} has rows`);
    assert.ok(rows.every((row) => row.is_demo === 1), `${table} is flagged`);
  }
});

test("the centre is Maple Grove in Winnipeg with rooms, hours, open spots and no invented photo", () => {
  assert.equal(plan.centre.name, "Maple Grove Early Learning Centre");
  assert.equal(plan.centre.city, "Winnipeg");
  assert.equal(plan.centre.province, "MB");
  assert.match(plan.centre.hours, /Monday to Friday, 7:30 a\.m\. to 5:30 p\.m\./);
  assert.match(plan.centre.hours_fr, /7 h 30 à 17 h 30/);
  assert.equal(plan.centre.photos, "", "branded placeholder, never another centre's photos");
  assert.match(plan.centre.description, /demonstration listing\. It is not a real centre/);
  assert.match(plan.centre.description_fr, /fiche de démonstration/);
  assert.deepEqual(rowsOf("care_rooms").map((r) => [r.name, r.capacity]), [["Infants", 8], ["Toddlers", 12], ["Preschool", 24]]);
  assert.equal(plan.centre.licensed_capacity, 8 + 12 + 24);
  assert.deepEqual([plan.centre.spots_infant, plan.centre.spots_toddler, plan.centre.spots_preschool], [0, 1, 2]);
  assert.equal(plan.centre.rating_x10, 0);
  assert.equal(plan.centre.toddler_monthly, null, "no invented monthly fee");
  assert.equal(plan.centre.visibility, "admin_only");
  assert.ok(rowsOf("staff_shifts").some((s) => s.staff_name === "Jordan Lee" && s.room_band === "toddler" && s.staff_user_id === USERS.staff));
});

test("the $10-a-day pill comes from the province rule, not from the demo", () => {
  const input = { province: plan.centre.province, feeProgram: plan.centre.fee_program, name: plan.centre.name, city: plan.centre.city };
  assert.equal(listingSubsidy(input)?.subsidy_type, "ten_max");
  // The same stored code outside Manitoba earns nothing: the rule decides, not this data set.
  assert.equal(listingSubsidy({ ...input, province: "ON" }), null);
  assert.doesNotMatch(src("src/lib/demo-workspace.ts"), /badgeTen|CA\$10 \/ Day|subsidy_label/);
});

test("history is relative to now: tour tomorrow 10:00, offer until 5 p.m., cert in 25 days", () => {
  assert.equal(plan.today, "2026-12-07");
  assert.equal(winnipeg(plan.summary.tourAt), "2026-12-08, 10:00");
  assert.equal(winnipeg(plan.summary.offerExpiresAt), "2026-12-07, 17:00");
  assert.equal(plan.summary.certExpiresOn, "2027-01-01");
  assert.equal(plan.summary.startDate, "2027-01-04");
  const tour = rowsOf("tour_requests")[0];
  assert.equal(tour.status, "accepted");
  assert.deepEqual(JSON.parse(tour.preferred_times), [{ date: "2026-12-08", time: "10:00" }]);
  const offer = rowsOf("spot_offers")[0];
  assert.equal(offer.status, "open");
  const messages = rowsOf("messages");
  const parent = messages.filter((m) => m.sender === "parent").length;
  const centre = messages.filter((m) => m.sender === "provider").length;
  assert.ok(parent >= 4 && parent <= 6, `parent messages ${parent}`);
  assert.ok(centre >= 4 && centre <= 6, `centre messages ${centre}`);
  for (const row of plan.rows) {
    for (const col of ["created_at", "at", "offered_at", "paid_at", "responded_at", "sent_at"]) {
      if (typeof row.values[col] === "string") assert.ok(new Date(row.values[col]) <= NOW, `${row.table}.${col} is in the past`);
    }
  }
  const bills = rowsOf("invoices");
  assert.deepEqual(bills.map((b) => b.status), ["paid", "sent"]);
  assert.ok(bills.every((b) => /Stripe test mode/.test(b.memo)));
  assert.equal(rowsOf("attendance").filter((a) => a.status === "departed").length, 3);
  assert.equal(rowsOf("daily_journals").length, 3);
  assert.equal(rowsOf("absence_reports").length, 1);
  assert.ok(messages.some((m) => /immunization record/.test(m.body)), "document request");
  assert.equal(rowsOf("listing_claims")[0].status, "pending");
  assert.equal(rowsOf("safety_reports")[0].status, "open");
  assert.equal(rowsOf("reviews")[0].status, "pending");
});

test("a late reset still shows a live offer", () => {
  const late = new Date("2026-12-07T22:50:00Z"); // 4:50 p.m. in Winnipeg
  assert.equal(winnipeg(spotOfferExpiry(late, localDay(late)).toISOString()), "2026-12-08, 17:00");
  const latePlan = buildDemoPlan({ now: late, token: TOKEN, users: USERS, claimCode: "1" });
  for (const row of latePlan.rows) {
    if (typeof row.values.created_at === "string") assert.ok(new Date(row.values.created_at) <= late);
  }
});

test("demo centres never reach search, city hubs or the sitemap; the private link opens with noindex", () => {
  for (const row of [plan.centre, plan.claimCentre]) {
    const input = listingVisibilityInputFromDb(row);
    assert.equal(isPublicListing(input), false);
    // Even if the visibility and test flags were cleared, is_demo alone keeps it out.
    assert.equal(isPublicListing({ ...input, visibility: "public", isTest: 0 }), false);
    assert.equal(hideListingFromPublicPage(input), false, "the exact private slug renders");
    assert.equal(isExactSlugDemoListing(input), true, "and is marked noindex");
  }
  const real = { id: "mb-1", slug: "real-centre", name: "Real Centre", province: "MB", visibility: "public" };
  assert.deepEqual(publicSitemapSlugs([real, listingVisibilityInputFromDb(plan.centre)]), ["real-centre"]);
  assert.match(plan.centre.slug, /^maple-grove-early-learning-centre-[a-f0-9]{20}$/, "unguessable link");
  assert.match(src("src/lib/server/daycares.ts"), /noindex: isExactSlugDemoListing\(found\)/);
});

test("the demo owner and staff see the demo centre on their desk; nobody else does", () => {
  const input = { ...listingVisibilityInputFromDb(plan.centre), claimStatus: "approved" };
  assert.equal(providerDeskListingVisible(input, { ownedByViewer: true }), true);
  assert.equal(providerDeskListingVisible(input, { ownedByViewer: false }), false);
});

test("the send gate stops non-essential email and SMS to demo recipients", async () => {
  const store = {
    async loadControls() {
      return defaultControls();
    },
    async consume() {
      return true;
    },
    async noteBlocked() {
      return false;
    },
  };
  const demo = new Set(["demo-parent@kidease.ca", "2045550142"]);
  const gate = createOutboundGate({
    store,
    env: {},
    log: () => {},
    isDemoRecipient: async ({ to }) => demo.has(to),
  });
  assert.deepEqual(await gate.gateEmail({ to: "demo-parent@kidease.ca", subject: "Tour tomorrow" }), { allow: false, reason: "demo_recipient" });
  assert.deepEqual(await gate.gateSms({ to: "2045550142", body: "Hi" }), { allow: false, reason: "demo_recipient" });
  // Sign-in codes still reach Kyle's own demo mailbox so he can log in.
  assert.equal((await gate.gateEmail({ to: "demo-parent@kidease.ca", subject: "Code", essential: true })).allow, true);
  assert.equal((await gate.gateEmail({ to: "parent@example.com", subject: "Hi" })).allow, true);
  assert.match(blockedMessage("demo_recipient"), /demo account/);
  // The live gate is wired to the demo lookup; push and analytics ask it too.
  assert.match(src("src/lib/server/outbound-gate.ts"), /isDemoRecipient,/);
  for (const file of ["src/lib/server/push.server.ts", "src/lib/server/web-push-send.ts", "src/lib/server/product-events.ts", "src/lib/server/ghl-lead-push.ts", "src/lib/server/ghl-form-lead.ts"]) {
    assert.match(src(file), /isDemoUserId/, file);
  }
});

test("GHL never receives a demo account, even before Kyle flags it", async () => {
  const pushed = [];
  const skips = [];
  const result = await runLeadPush(
    { userId: "u-parent", role: "parent", trigger: "parent_signup", email: "demo-parent@kidease.ca" },
    {
      env: { FEATURE_GHL_LEAD_PUSH: "1" },
      now: NOW.toISOString(),
      force: true,
      loadRow: async () => null,
      saveRow: async () => {},
      onSkip: (reason) => skips.push(reason),
      pushContact: async (payload) => {
        pushed.push(payload);
        return { ok: true, skipped: false, contactId: "c", opportunityId: "o" };
      },
    },
  );
  assert.equal(result.tookOver, false);
  assert.deepEqual(skips, ["demo-account"]);
  assert.equal(pushed.length, 0);
  const flagged = await runLeadPush(
    { userId: "u-x", role: "parent", trigger: "parent_signup", email: "colleague@kidease.ca", isDemo: true },
    { env: { FEATURE_GHL_LEAD_PUSH: "1" }, now: NOW.toISOString(), force: true, loadRow: async () => null, saveRow: async () => {}, pushContact: async (p) => (pushed.push(p), { ok: true, skipped: false, contactId: "c", opportunityId: "o" }) },
  );
  assert.equal(flagged.tookOver, false);
  assert.equal(pushed.length, 0);

  let calls = 0;
  const fetchImpl = async () => {
    calls += 1;
    return new Response("{}", { status: 200 });
  };
  const env = { FEATURE_GHL_LEAD_PUSH: "1", FEATURE_GHL_INTAKE: "1", GHL_API_TOKEN: "pit-fake", GHL_PARENT_WEBHOOK_URL: "https://example.invalid/hook" };
  assert.deepEqual(await postGhlFormLead({ form: "tour", email: "demo-parent@kidease.ca", env, fetchImpl }), { ok: true, skipped: true, reason: "demo-account" });
  assert.deepEqual(await postGhlSignupIntake({ trigger: "parent_signup", email: "demo-parent@kidease.ca", env, fetchImpl }), { ok: true, skipped: true, reason: "demo-account" });
  assert.equal(calls, 0);
});

test("browser analytics treat demo accounts as internal and go quiet", () => {
  assert.equal(isInternalQaTraffic({ email: "demo-parent@kidease.ca" }), true);
  assert.match(src("src/components/posthog-boot.tsx"), /isDemoWorkspaceEmail\(user\.primaryEmail\)/);
});

test("government counts skip demo centres", () => {
  const gov = src("src/lib/server/gov-desk.ts");
  assert.match(gov, /isDemo: row\.is_demo/);
  for (const table of ["listing_change_requests", "serious_incidents", "licensing_complaints", "staff_credentials", "compliance_dates", "fee_cap_flags"]) {
    const at = gov.indexOf(`from ${table}`);
    assert.ok(at > 0, table);
    assert.match(gov.slice(at, at + 400), /coalesce\(d\.is_demo, 0\) = 0/, table);
  }
  assert.match(src("src/lib/server/gov-data.server.ts"), /PUBLIC_LISTING_SQL/);
});

test("the screen is Kyle-only under /admin, in the System menu, with EN, FR and 8 packs", () => {
  const route = src("src/routes/admin.demo.tsx");
  assert.match(route, /createFileRoute\("\/admin\/demo"\)/);
  assert.match(route, /beforeLoad: beforeLoadAdminDesk/);
  assert.match(route, /noindex, nofollow/);
  const server = src("src/lib/server/demo-workspace.ts");
  assert.equal(server.split("createServerFn(").length - 1, server.split("await requireAdmin(context.userId)").length - 1);
  assert.match(src("src/routes/admin.tsx"), /pathname === "\/admin\/demo"/);
  assert.match(src("src/routeTree.gen.ts"), /'\/admin\/demo': typeof AdminDemoRoute/);
  assert.ok(DESK_NAV.admin.some((item) => item.id === "demo" && item.href === "/admin/demo"));
  assert.ok(DESK_GROUPS.admin.find((g) => g.id === "system").itemIds.includes("demo"));
  const keys = Object.keys(en).filter((key) => key === "adminNavDemo" || key.startsWith("adminDemo"));
  assert.ok(keys.length >= 25);
  for (const key of keys) {
    assert.match(en[key], /\S/, key);
    assert.match(fr[key], /\S/, `fr:${key}`);
    assert.notEqual(fr[key], en[key], `fr:${key} is translated`);
  }
  for (const locale of ["ar", "de", "es", "it", "pa", "tl", "yue", "zh"]) {
    const pack = JSON.parse(src(`src/lib/i18n/${locale}.json`));
    for (const key of keys) assert.match(pack[key] ?? "", /\S/, `${locale}:${key}`);
  }
});

test("migration 0238 is additive and has a down file", () => {
  const up = src("migrations/0238_demo_workspace.sql");
  assert.ok(existsSync(join(root, "migrations/down/0238_demo_workspace.sql")));
  assert.match(up, /down\/0238_demo_workspace\.sql/);
  assert.match(up, /alter table "user" add column if not exists is_demo int not null default 0/);
  const statements = up.replace(/--.*$/gm, "");
  assert.doesNotMatch(statements, /\b(drop|delete|update|truncate)\b/i);
  assert.doesNotMatch(src("src/lib/server/demo-workspace-store.ts"), /stripe\.|api\.stripe\.com|subscription/i);
});
