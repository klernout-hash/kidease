import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACCESS_NOT_FOUND } from "../src/lib/access-control.ts";
import { productFlagRows } from "../src/lib/admin-feature-registry.ts";
import { handbookEmailEnabled } from "../src/lib/features.ts";
import { FEATURE_FLAG_CATALOG, FLAG_DEFAULTS } from "../src/lib/flags.ts";
import { MANAGER_GRANTS, STAFF_AREA_DENIED } from "../src/lib/staff-permissions.ts";
import {
  HANDBOOK_DASHBOARD_EMPTY,
  HANDBOOK_DISTRIBUTION_PLACEHOLDER,
  HANDBOOK_DISTRIBUTION_READ_HREF,
  audienceHash,
  decideHandbookDistributionManage,
  decideMarkHandbookOpened,
  defaultHandbookDueOn,
  ensureHandbookDelivery,
  handbookBannerText,
  handbookDeliveryRetentionUntil,
  handbookEmailPlan,
  handbookSendTitle,
  ownHandbookDeliveries,
  parseHandbookAudience,
  parseHandbookDueOn,
  previewHandbookAudience,
  resolveHandbookAudience,
  sendHandbook,
  summarizeHandbookDeliveries,
} from "../src/lib/staff-handbook-distribution.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const m = (id, role, extra = {}) => ({
  id,
  daycareId: "d1",
  userId: `u-${id}`,
  role,
  status: "active",
  name: `Name ${id}`,
  ...extra,
});

const MEMBERS = [
  m("owner1", "owner"),
  m("man1", "manager"),
  m("st1", "staff"),
  m("st2", "staff"),
  m("ro1", "read_only"),
  m("gone", "staff", { status: "revoked" }),
  m("other", "staff", { daycareId: "d2" }),
];

/** In-memory store that keeps the same unique keys as the planned tables. */
function memoryStore() {
  const distributions = [];
  const deliveries = [];
  return {
    distributions,
    deliveries,
    async findDistribution(versionId, hash) {
      return (
        distributions.find((row) => row.versionId === versionId && row.audienceHash === hash) ??
        null
      );
    },
    async listDistributions(versionId) {
      return distributions.filter((row) => row.versionId === versionId);
    },
    async insertDistribution(row) {
      const found = await this.findDistribution(row.versionId, row.audienceHash);
      if (found) return found;
      distributions.push(row);
      return row;
    },
    async listDeliveries(distributionId) {
      return deliveries.filter((row) => row.distributionId === distributionId);
    },
    async listMemberDeliveries(memberId, versionId) {
      const ids = new Set(
        distributions.filter((row) => row.versionId === versionId).map((row) => row.id),
      );
      return deliveries.filter((row) => row.memberId === memberId && ids.has(row.distributionId));
    },
    async insertDeliveries(rows) {
      for (const row of rows) {
        const dup = deliveries.some(
          (have) =>
            have.distributionId === row.distributionId &&
            have.memberId === row.memberId &&
            have.channel === row.channel,
        );
        if (!dup) deliveries.push(row);
      }
    },
  };
}

function deps(store, extra = {}) {
  let n = 0;
  const notices = [];
  return {
    notices,
    deps: {
      store,
      notifyInApp: (notice) => {
        notices.push(notice);
      },
      newId: (prefix) => `${prefix}_${++n}`,
      now: () => new Date("2026-11-28T15:00:00.000Z"),
      ...extra,
    },
  };
}

const sendInput = (audience, extra = {}) => ({
  versionId: "v2",
  daycareId: "d1",
  audience,
  dueOn: "2026-12-10",
  sentBy: "u-owner1",
  members: MEMBERS,
  emailFlagOn: false,
  ...extra,
});

test("FEATURE_HANDBOOK_EMAIL is registered and off by default", () => {
  assert.equal(FLAG_DEFAULTS.FEATURE_HANDBOOK_EMAIL, false);
  assert.equal(handbookEmailEnabled({}), false);
  assert.equal(handbookEmailEnabled({ FEATURE_HANDBOOK_EMAIL: "1" }), true);
  const row = FEATURE_FLAG_CATALOG.find((item) => item.key === "FEATURE_HANDBOOK_EMAIL");
  assert.equal(row?.defaultOn, false);
  assert.match(row.summary, /No email is sent/);
  assert.equal(
    productFlagRows().find((item) => item.key === "FEATURE_HANDBOOK_EMAIL")?.category,
    "daycare",
  );
  assert.match(read(".env.example"), /^FEATURE_HANDBOOK_EMAIL=0$/m);
  assert.match(
    read("docs/flags.md"),
    /FEATURE_HANDBOOK_EMAIL.*Off\. Handbook notices are in the app only\. No email is sent\./,
  );
});

test("audienceHash is stable for the same set in any order", async () => {
  const a = await audienceHash({ kind: "people", memberIds: ["st2", "st1", "ro1"] });
  const b = await audienceHash({ kind: "people", memberIds: ["ro1", "st1", "st2", "st1"] });
  assert.equal(a, b);
  assert.equal(
    await audienceHash({ kind: "role", roles: ["staff", "manager"] }),
    await audienceHash({ kind: "role", roles: ["manager", "staff"] }),
  );
  assert.notEqual(a, await audienceHash({ kind: "people", memberIds: ["st1", "st2"] }));
  assert.notEqual(
    await audienceHash({ kind: "all" }),
    await audienceHash({ kind: "role", roles: ["staff"] }),
  );
  assert.match(a, /^[0-9a-f]{64}$/);
});

test("parseHandbookAudience keeps only known shapes", () => {
  assert.deepEqual(parseHandbookAudience({ kind: "all", extra: 1 }), { kind: "all" });
  assert.deepEqual(
    parseHandbookAudience({ kind: "role", roles: ["staff", "owner", "admin", "staff"] }),
    {
      kind: "role",
      roles: ["staff"],
    },
  );
  assert.equal(parseHandbookAudience({ kind: "role", roles: ["owner"] }), null);
  assert.equal(parseHandbookAudience({ kind: "people", memberIds: [] }), null);
  assert.equal(parseHandbookAudience({ kind: "room" }), null);
  assert.equal(parseHandbookAudience(null), null);
  assert.deepEqual(parseHandbookAudience({ kind: "people", memberIds: [" st1 ", 5, "bad id!"] }), {
    kind: "people",
    memberIds: ["st1"],
  });
});

test("previewAudience counts only active members of this centre", () => {
  const all = previewHandbookAudience({
    daycareId: "d1",
    audience: { kind: "all" },
    members: MEMBERS,
  });
  assert.equal(all.count, 4, "owner, revoked and other-centre rows are left out");
  assert.deepEqual(all.names, ["Name man1", "Name ro1", "Name st1", "Name st2"]);
  const staff = previewHandbookAudience({
    daycareId: "d1",
    audience: { kind: "role", roles: ["staff"] },
    members: MEMBERS,
  });
  assert.deepEqual(staff.names, ["Name st1", "Name st2"]);
});

test("revoked and other-centre members are excluded even if their ids are passed in", () => {
  const picked = resolveHandbookAudience({
    daycareId: "d1",
    audience: { kind: "people", memberIds: ["st1", "gone", "other", "owner1", "nobody"] },
    members: MEMBERS,
  });
  assert.deepEqual(
    picked.map((row) => row.id),
    ["st1"],
  );
});

test("sendHandbook writes one distribution and one in-app delivery per selected recipient", async () => {
  const store = memoryStore();
  const { deps: d, notices } = deps(store);
  const out = await sendHandbook(
    sendInput({ kind: "people", memberIds: ["st1", "ro1", "gone", "other"] }),
    d,
  );
  assert.equal(out.ok, true);
  assert.equal(store.distributions.length, 1);
  assert.deepEqual(store.deliveries.map((row) => row.memberId).sort(), ["ro1", "st1"]);
  assert.ok(
    store.deliveries.every((row) => row.channel === "in_app" && row.emailStatus === "held"),
  );
  assert.deepEqual(
    notices.map((row) => row.userId).sort(),
    ["u-ro1", "u-st1"],
    "only selected recipients get a notice",
  );
  assert.ok(
    !notices.some((row) => row.userId === "u-gone" || row.userId === "u-other"),
    "revoked never contacted",
  );
});

test("sendHandbook twice gives the same row counts", async () => {
  const store = memoryStore();
  const { deps: d, notices } = deps(store);
  const first = await sendHandbook(sendInput({ kind: "role", roles: ["staff", "manager"] }), d);
  const second = await sendHandbook(sendInput({ kind: "role", roles: ["manager", "staff"] }), d);
  assert.equal(first.ok && first.result.created, true);
  assert.equal(second.ok && second.result.created, false);
  assert.equal(second.ok && second.result.newDeliveries, 0);
  assert.equal(store.distributions.length, 1);
  assert.equal(store.deliveries.length, 3);
  assert.equal(notices.length, 3, "no second notice");
});

test("sendHandbook refuses an empty or bad audience", async () => {
  const store = memoryStore();
  const { deps: d } = deps(store);
  assert.deepEqual(await sendHandbook(sendInput({ kind: "nope" }), d), {
    ok: false,
    error: "audience",
  });
  assert.deepEqual(await sendHandbook(sendInput({ kind: "people", memberIds: ["gone"] }), d), {
    ok: false,
    error: "empty",
  });
  assert.equal(store.distributions.length, 0);
});

test("pause guard: with the email flag on or off the mailer and SMS spies get zero calls", async () => {
  for (const emailFlagOn of [false, true]) {
    const store = memoryStore();
    const calls = [];
    const spy =
      (name) =>
      (...args) => {
        calls.push([name, args]);
      };
    const { deps: d } = deps(store, {
      sendTransactionalMail: spy("mail"),
      sendSms: spy("sms"),
      sendPush: spy("push"),
    });
    const out = await sendHandbook(sendInput({ kind: "all" }, { emailFlagOn }), d);
    assert.equal(calls.length, 0, `flag ${emailFlagOn ? "on" : "off"}`);
    assert.deepEqual(out.ok && out.result.email, {
      deliver: false,
      reason: "held",
      emailStatus: "held",
    });
    assert.equal(store.deliveries.length, 4, "in-app rows are still written");
  }
  assert.deepEqual(handbookEmailPlan({ flagOn: true }), {
    deliver: false,
    reason: "held",
    emailStatus: "held",
  });
  const source = read("src/lib/staff-handbook-distribution.ts");
  assert.doesNotMatch(
    source,
    /from\s+["'][^"']*(transactional-mail|sms|twilio|push|outbound|notify|server\/)[^"']*["']/i,
  );
  assert.doesNotMatch(source, /sendTransactionalMail\(|fetch\(/);
});

test("a new member gets a delivery on first load and a second load adds none", async () => {
  const store = memoryStore();
  const { deps: d, notices } = deps(store);
  await sendHandbook(sendInput({ kind: "all" }), d);
  const newbie = m("new1", "staff");
  const first = await ensureHandbookDelivery(
    { member: newbie, daycareId: "d1", currentVersionId: "v2" },
    d,
  );
  const second = await ensureHandbookDelivery(
    { member: newbie, daycareId: "d1", currentVersionId: "v2" },
    d,
  );
  assert.equal(first.added, true);
  assert.equal(second.added, false);
  assert.equal(store.deliveries.filter((row) => row.memberId === "new1").length, 1);
  assert.equal(notices.filter((row) => row.userId === "u-new1").length, 1);
});

test("lazy delivery never widens a send to chosen people and skips revoked or other centres", async () => {
  const store = memoryStore();
  const { deps: d } = deps(store);
  await sendHandbook(sendInput({ kind: "people", memberIds: ["st1"] }), d);
  const load = (member, currentVersionId = "v2") =>
    ensureHandbookDelivery({ member, daycareId: "d1", currentVersionId }, d);
  assert.equal((await load(m("new1", "staff"))).added, false, "people-only send");
  await sendHandbook(sendInput({ kind: "role", roles: ["manager"] }), d);
  assert.equal((await load(m("new2", "staff"))).added, false, "role not covered");
  assert.equal((await load(m("new3", "manager"))).added, true, "role covered");
  await sendHandbook(sendInput({ kind: "all" }), d);
  assert.equal((await load(m("new4", "staff", { status: "revoked" }))).added, false);
  assert.equal((await load(m("new5", "staff", { daycareId: "d2" }))).added, false);
  assert.equal((await load(m("new6", "owner"))).added, false);
  assert.equal((await load(m("new7", "staff"), null)).added, false, "nothing published");
});

const nf = { ok: false, status: 404, error: ACCESS_NOT_FOUND };
const forbidden = { ok: false, status: 403, error: STAFF_AREA_DENIED };
const membership = (role, preset = role, permissions = null, daycareId = "d1") => ({
  daycareId,
  role,
  preset,
  permissions,
});

test("role gate for listDeliveries: Guest/Unenrolled/Enrolled/Gov/Admin 404, Staff 403, Owner 200", () => {
  const gate = (appRole, ownsTarget, member, extra = {}) =>
    decideHandbookDistributionManage({
      flagOn: true,
      appRole,
      ownsTarget,
      membership: member,
      targetDaycareId: "d1",
      distributionDaycareId: "d1",
      ...extra,
    });
  assert.deepEqual(gate("guest", false, null), nf, "guest");
  assert.deepEqual(gate(null, false, null), nf, "no session");
  assert.deepEqual(gate("parent", false, null), nf, "unenrolled parent");
  assert.deepEqual(
    gate("parent", false, null),
    nf,
    "enrolled parent has a booking, not a membership",
  );
  assert.deepEqual(gate("provider", false, membership("staff")), forbidden, "staff");
  assert.deepEqual(gate("provider", false, membership("read_only", null)), forbidden, "read-only");
  assert.deepEqual(gate("provider", true, null), { ok: true }, "owner");
  assert.deepEqual(gate("government", false, null), nf, "government");
  assert.deepEqual(gate("admin", true, null), nf, "Admin has no access to centre lists");
  assert.deepEqual(gate("support", false, null), nf);
  assert.deepEqual(gate("support_lead", false, null), nf);
  assert.deepEqual(
    gate("provider", false, membership("manager")),
    { ok: true },
    "manager preset can distribute and view status",
  );
  assert.deepEqual(
    gate(
      "provider",
      false,
      membership("manager", "custom", { ...MANAGER_GRANTS, handbook: "view" }),
    ),
    forbidden,
    "owner can lower a manager’s handbook access",
  );
  assert.deepEqual(gate("provider", false, null), nf, "provider of another centre");
  assert.deepEqual(
    gate("provider", false, membership("manager", "custom", { handbook: "edit" }, "d2")),
    nf,
  );
  assert.deepEqual(
    gate("provider", true, null, { distributionDaycareId: "d2" }),
    nf,
    "distribution of another centre",
  );
  assert.deepEqual(gate("provider", true, null, { flagOn: false }), nf, "flag off");
});

test("markHandbookOpened works only for the member who owns the delivery", () => {
  const delivery = { memberId: "st1", userId: "u-st1", openedAt: null };
  const now = new Date("2026-11-29T10:00:00.000Z");
  const mark = (extra) =>
    decideMarkHandbookOpened({
      flagOn: true,
      appRole: "provider",
      actorUserId: "u-st1",
      actorMemberId: "st1",
      delivery,
      now,
      ...extra,
    });
  assert.deepEqual(mark({}), { ok: true, openedAt: now.toISOString(), changed: true });
  assert.deepEqual(
    mark({ actorUserId: "u-st2", actorMemberId: "st2" }),
    nf,
    "another member's delivery",
  );
  assert.deepEqual(mark({ actorMemberId: "st2" }), nf);
  assert.deepEqual(
    mark({ actorUserId: "u-owner1", actorMemberId: "owner1" }),
    nf,
    "even the owner",
  );
  assert.deepEqual(mark({ delivery: null }), nf);
  assert.deepEqual(mark({ flagOn: false }), nf);
  assert.deepEqual(mark({ appRole: "admin" }), nf);
  const opened = "2026-11-28T16:00:00.000Z";
  assert.deepEqual(mark({ delivery: { ...delivery, openedAt: opened } }), {
    ok: true,
    openedAt: opened,
    changed: false,
  });
});

test("staff only ever see their own delivery rows", () => {
  const rows = [
    { id: "a", userId: "u-st1" },
    { id: "b", userId: "u-st2" },
  ];
  assert.deepEqual(
    ownHandbookDeliveries(rows, "u-st1").map((row) => row.id),
    ["a"],
  );
  assert.deepEqual(ownHandbookDeliveries(rows, null), []);
});

test("dashboard has a 3-step bar, status chips and an empty state", () => {
  const empty = summarizeHandbookDeliveries({ deliveries: [], names: new Map() });
  assert.equal(empty.empty, true);
  assert.equal(HANDBOOK_DASHBOARD_EMPTY.en, "Nobody yet. Send your first handbook.");
  const board = summarizeHandbookDeliveries({
    deliveries: [
      { id: "1", memberId: "st1", openedAt: "2026-11-28T16:00:00.000Z" },
      { id: "2", memberId: "st2", openedAt: null },
      { id: "3", memberId: "ro1", openedAt: "2026-11-28T17:00:00.000Z" },
    ],
    names: new Map([
      ["st1", "Amy"],
      ["st2", "Bo"],
      ["ro1", "Cy"],
    ]),
    signedMemberIds: new Set(["ro1"]),
  });
  assert.deepEqual(
    { delivered: board.delivered, opened: board.opened, signed: board.signed },
    { delivered: 3, opened: 2, signed: 1 },
  );
  assert.deepEqual(
    board.rows.map((row) => [row.name, row.status]),
    [
      ["Amy", "opened"],
      ["Bo", "delivered"],
      ["Cy", "signed"],
    ],
  );
});

test("banner and confirm copy in EN and FR with fr-CA dates", () => {
  assert.equal(
    handbookBannerText({ label: "v2.0", dueOn: "2026-12-10", language: "en" }),
    "New handbook v2.0. Please read and sign by Dec 10.",
  );
  assert.equal(
    handbookBannerText({ label: "v2.0", dueOn: "2026-12-10", language: "fr" }),
    "Nouveau guide v2.0. Lisez-le et signez-le d’ici le 10 déc.",
  );
  assert.equal(
    handbookBannerText({ label: "v1.0", dueOn: null, language: "en" }),
    "New handbook v1.0. Please read and sign it.",
  );
  assert.equal(
    handbookSendTitle({ label: "v2.0", count: 14, language: "en" }),
    "Send v2.0 to 14 people",
  );
  assert.equal(
    handbookSendTitle({ label: "v2.0", count: 1, language: "fr" }),
    "Envoyer v2.0 à 1 personne",
  );
});

test("Kyle's open settings stay configurable: no default due date unless one is set", () => {
  assert.equal(HANDBOOK_DISTRIBUTION_PLACEHOLDER.status, "placeholder");
  assert.equal(defaultHandbookDueOn("2026-11-28", HANDBOOK_DISTRIBUTION_PLACEHOLDER), null);
  const cfg = { ...HANDBOOK_DISTRIBUTION_PLACEHOLDER, defaultDueDays: 14 };
  assert.equal(defaultHandbookDueOn("2026-11-28", cfg), "2026-12-12");
  assert.equal(defaultHandbookDueOn("2026-11-28", { ...cfg, defaultDueDays: 7 }), "2026-12-05");
  assert.deepEqual(parseHandbookDueOn("", "2026-11-28"), { ok: true, dueOn: null });
  assert.deepEqual(parseHandbookDueOn("2026-12-10", "2026-11-28"), {
    ok: true,
    dueOn: "2026-12-10",
  });
  assert.deepEqual(parseHandbookDueOn("2026-11-27", "2026-11-28"), { ok: false }, "past");
  assert.deepEqual(parseHandbookDueOn("2026-02-30", "2026-01-01"), { ok: false }, "not a real day");
});

test("distribution points staff to My shift and uses the shared seven-year retention", () => {
  assert.equal(HANDBOOK_DISTRIBUTION_READ_HREF, "/provider?desk=shift");
  const deliveredAt = "2026-11-28T15:00:00.000Z";
  const openedAt = "2026-12-01T15:00:00.000Z";
  assert.equal(
    handbookDeliveryRetentionUntil({ deliveredAt, openedAt: null })?.toISOString(),
    "2033-11-28T15:00:00.000Z",
  );
  assert.equal(
    handbookDeliveryRetentionUntil({ deliveredAt, openedAt })?.toISOString(),
    "2033-12-01T15:00:00.000Z",
  );
});
