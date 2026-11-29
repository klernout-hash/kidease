import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACCESS_NOT_FOUND } from "../src/lib/access-control.ts";
import {
  ACK_MESSAGES,
  DEFAULT_HANDBOOK_ACK_ACCESS,
  DEFAULT_HANDBOOK_REMINDERS,
  HANDBOOK_FLAG,
  ackCheckboxLabel,
  buildHandbookAckReceipt,
  buildHandbookAcknowledgement,
  decideHandbookAckAccess,
  decideHandbookSign,
  handbookAckRetentionEndsOn,
  handbookSignBaseline,
  hashIpPrefix,
  planHandbookReminders,
  planResignDueItems,
  rejectHandbookAcknowledgement,
  sanitizeReminderConfig,
  staffHandbookStatus,
  summarizeHandbookTeam,
  validateAckInput,
} from "../src/lib/staff-handbook-ack.ts";
import {
  HANDBOOK_FOOTER_EN,
  HANDBOOK_RETENTION_YEARS,
  handbookContentSha256,
  withHandbookFooter,
} from "../src/lib/staff-handbook.ts";
import { MANAGER_GRANTS, STAFF_AREA_DENIED } from "../src/lib/staff-permissions.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const V1 = {
  id: "v1",
  version: { major: 1, minor: 0 },
  changeType: "major",
  contentSha256: "a".repeat(64),
};
const V1_1 = {
  id: "v1.1",
  version: { major: 1, minor: 1 },
  changeType: "minor",
  contentSha256: "b".repeat(64),
};
const V2 = {
  id: "v2",
  version: { major: 2, minor: 0 },
  changeType: "major",
  contentSha256: "c".repeat(64),
};
const NOW = new Date("2026-11-28T15:30:00Z");

const ack = (version, memberId = "m1", extra = {}) => ({
  ...buildHandbookAcknowledgement({
    id: `ack-${version.id}-${memberId}`,
    version,
    memberId,
    userId: `u-${memberId}`,
    daycareId: "d1",
    typedName: "Alex Tremblay",
    locale: "en",
    now: NOW,
  }),
  ...extra,
});

test("the flag is reused, not a new one", () => {
  assert.equal(HANDBOOK_FLAG, "FEATURE_STAFF_HANDBOOK");
  const src = read("src/lib/staff-handbook-ack.ts");
  assert.doesNotMatch(
    src,
    /from "\.\/server|\.server"|kysely|from "\.\/db/i,
    "no server or db imports",
  );
  assert.doesNotMatch(src, /FEATURE_HANDBOOK_ACK/);
});

test("signing v1 after v2 is published gives 409, a wrong hash gives 409", () => {
  assert.deepEqual(
    decideHandbookSign({
      current: V2,
      request: { versionId: "v1", sha: V1.contentSha256 },
      existing: null,
    }),
    { ok: false, status: 409, error: "newer_version" },
  );
  assert.deepEqual(
    decideHandbookSign({
      current: V2,
      request: { versionId: "v2", sha: V1.contentSha256 },
      existing: null,
    }),
    { ok: false, status: 409, error: "hash_mismatch" },
  );
  assert.deepEqual(
    decideHandbookSign({ current: null, request: { versionId: "v1", sha: "x" }, existing: null }),
    { ok: false, status: 404, error: "not_found" },
  );
  assert.deepEqual(
    decideHandbookSign({
      current: V2,
      request: { versionId: "v2", sha: ` ${V2.contentSha256.toUpperCase()} ` },
      existing: null,
    }),
    { ok: true, action: "insert" },
  );
});

test("a double-tap sign gives one row: the second tap returns the existing record", () => {
  const first = decideHandbookSign({
    current: V2,
    request: { versionId: "v2", sha: V2.contentSha256 },
    existing: null,
  });
  assert.equal(first.action, "insert");
  const row = ack(V2);
  const second = decideHandbookSign({
    current: V2,
    request: { versionId: "v2", sha: V2.contentSha256 },
    existing: row,
  });
  assert.deepEqual(second, { ok: true, action: "existing", record: row });
  const rejected = rejectHandbookAcknowledgement({
    record: row,
    reason: "Wrong person",
    rejectedBy: "owner",
    now: NOW,
    language: "en",
  });
  assert.equal(rejected.ok, true);
  assert.equal(rejected.record.status, "rejected");
  assert.deepEqual(
    decideHandbookSign({
      current: V2,
      request: { versionId: "v2", sha: V2.contentSha256 },
      existing: rejected.record,
    }),
    { ok: true, action: "resign", existingId: row.id },
    "a rejected row is reset, not duplicated",
  );
  const noReason = rejectHandbookAcknowledgement({
    record: row,
    reason: " ",
    rejectedBy: "owner",
    now: NOW,
    language: "fr",
  });
  assert.equal(noReason.ok, false);
  assert.equal(noReason.message, ACK_MESSAGES.reason_required.fr);
});

test("the record is pinned to the server's version id and hash", async () => {
  const ip = await hashIpPrefix("203.0.113.9", "salt");
  assert.equal(ip.length, 16);
  assert.notEqual(ip, await hashIpPrefix("203.0.113.9", "other"));
  assert.equal(await hashIpPrefix("", "salt"), null);
  assert.equal(await hashIpPrefix("203.0.113.9", ""), null);
  const row = buildHandbookAcknowledgement({
    id: "a1",
    version: { ...V2, contentSha256: V2.contentSha256.toUpperCase() },
    memberId: "m1",
    userId: "u1",
    daycareId: "d1",
    typedName: "Alex",
    locale: "fr",
    now: NOW,
    ipHashPrefix: ip,
    userAgent: "x".repeat(900),
  });
  assert.equal(row.versionId, "v2");
  assert.equal(row.contentSha256, V2.contentSha256);
  assert.equal(row.signedAt, "2026-11-28T15:30:00.000Z");
  assert.equal(row.userAgent.length, 512);
  assert.equal(row.status, "signed");
  assert.ok(!JSON.stringify(row).includes("203.0.113.9"), "raw IP is never stored");
});

test("typed name and checkbox validation, EN and FR", () => {
  assert.deepEqual(
    validateAckInput({ typedName: "  Alex   Tremblay ", agreed: true, language: "en" }),
    {
      ok: true,
      typedName: "Alex Tremblay",
    },
  );
  const empty = validateAckInput({ typedName: "", agreed: false, language: "fr" });
  assert.equal(empty.ok, false);
  assert.deepEqual(
    empty.errors.map((e) => [e.field, e.key, e.message]),
    [
      ["typedName", "name_required", "Écrivez votre nom complet."],
      ["agreed", "agree_required", ACK_MESSAGES.agree_required.fr],
    ],
  );
  assert.equal(
    validateAckInput({ typedName: "A", agreed: true, language: "en" }).errors[0].key,
    "name_short",
  );
  assert.equal(
    validateAckInput({ typedName: "12", agreed: true, language: "en" }).errors[0].key,
    "name_short",
  );
  assert.equal(
    validateAckInput({ typedName: "a".repeat(121), agreed: true, language: "en" }).errors[0].key,
    "name_long",
  );
  assert.equal(
    validateAckInput({ typedName: "Zoé Côté", agreed: "true", language: "en" }).errors[0].key,
    "agree_required",
  );
  assert.equal(validateAckInput({ typedName: "Zoé Côté", agreed: true, language: "fr" }).ok, true);
});

test("copy never claims legal validity", () => {
  const label = (language) =>
    ackCheckboxLabel({ centreName: "Little Oaks", version: { major: 2, minor: 0 }, language });
  assert.equal(label("en"), "I have read and understand Little Oaks handbook v2.0.");
  assert.equal(label("fr"), "J’ai lu et compris le guide v2.0 de Little Oaks.");
  const all = [
    label("en"),
    label("fr"),
    ...Object.values(ACK_MESSAGES).flatMap((m) => [m.en, m.fr]),
  ].join("\n");
  assert.doesNotMatch(
    all,
    /legal|binding|valid|juridique|légal|valide|e-signature|signature électronique/i,
  );
  for (const message of Object.values(ACK_MESSAGES)) {
    assert.ok(message.en.trim() && message.fr.trim());
    assert.notEqual(message.en, message.fr);
  }
});

test("major revision needs a new acknowledgement, minor does not", () => {
  assert.equal(handbookSignBaseline([V1, V1_1]).id, "v1");
  assert.equal(handbookSignBaseline([V2, V1, V1_1]).id, "v2");
  const status = (versions, acks, extra = {}) =>
    staffHandbookStatus({
      memberId: "m1",
      name: "Alex",
      versions,
      acknowledgements: acks,
      today: "2026-11-28",
      ...extra,
    });
  assert.equal(
    status([V1, V1_1], [ack(V1)]).state,
    "signed_current",
    "minor: v1 signature still counts",
  );
  assert.equal(status([V1, V1_1, V2], [ack(V1)]).state, "needs_resign", "major: sign again");
  assert.equal(status([V1, V1_1, V2], [ack(V1), ack(V2)]).state, "signed_current");
  assert.equal(
    status([V1, V2], [ack(V2, "m1", { status: "rejected" })]).state,
    "not_signed",
    "rejected does not count",
  );
  assert.equal(status([V1], [ack(V1, "m2")]).state, "not_signed", "someone else's row");
  const late = status([V1, V2], [ack(V1)], { dueOn: "2026-11-20" });
  assert.equal(late.overdue, true);
  assert.equal(late.signedVersionId, "v1");
  assert.equal(
    status([V1, V2], [], { dueOn: "2026-11-28" }).overdue,
    false,
    "due today is not overdue",
  );
  assert.equal(
    status([V1], [ack(V1)], { dueOn: "2026-11-01" }).overdue,
    false,
    "signed is never overdue",
  );
});

test("major publish adds due items, minor publish adds none, a second run adds none", () => {
  const base = {
    versionId: "v2",
    previousSignerIds: ["m1", "m2", "m1", "gone"],
    activeMemberIds: ["m1", "m2", "m3"],
    dueOn: "2026-12-12",
  };
  assert.deepEqual(planResignDueItems({ ...base, changeType: "minor" }), []);
  const items = planResignDueItems({ ...base, changeType: "major" });
  assert.deepEqual(
    items.map((row) => row.memberId),
    ["m1", "m2"],
  );
  assert.deepEqual(
    planResignDueItems({ ...base, changeType: "major", existingDueMemberIds: ["m1", "m2"] }),
    [],
  );
});

test("owner summary counts and orders the team", () => {
  const rows = [
    {
      memberId: "a",
      name: "Zoé",
      state: "signed_current",
      overdue: false,
      dueOn: null,
      signedVersionId: "v2",
      signedAt: null,
    },
    {
      memberId: "b",
      name: "Bea",
      state: "not_signed",
      overdue: false,
      dueOn: "2026-12-01",
      signedVersionId: null,
      signedAt: null,
    },
    {
      memberId: "c",
      name: "Cam",
      state: "needs_resign",
      overdue: true,
      dueOn: "2026-11-01",
      signedVersionId: "v1",
      signedAt: null,
    },
    {
      memberId: "d",
      name: "Ari",
      state: "needs_resign",
      overdue: false,
      dueOn: null,
      signedVersionId: "v1",
      signedAt: null,
    },
  ];
  const summary = summarizeHandbookTeam(rows);
  assert.deepEqual(
    [summary.total, summary.signed, summary.needsResign, summary.notSigned, summary.overdue],
    [4, 1, 2, 1, 1],
  );
  assert.deepEqual(
    summary.rows.map((row) => row.memberId),
    ["c", "d", "b", "a"],
  );
});

const nf = { ok: false, status: 404, error: ACCESS_NOT_FOUND };
const forbidden = { ok: false, status: 403, error: STAFF_AREA_DENIED };
const ownerOnly = { ownsTarget: true, membership: null };
const none = { ownsTarget: false, membership: null };
const member = (role, preset, permissions = null) => ({
  ownsTarget: false,
  membership: { daycareId: "d1", role, preset, permissions },
});
const gate = (appRole, actor, action, extra = {}) =>
  decideHandbookAckAccess({ flagOn: true, appRole, ...actor, action, ...extra });

test("access table: sign own", () => {
  const sign = { kind: "sign" };
  assert.deepEqual(gate("guest", none, sign), nf, "guest");
  assert.deepEqual(gate(null, none, sign), nf, "no session");
  assert.deepEqual(gate("parent", none, sign), nf, "unenrolled parent");
  assert.deepEqual(gate("parent", ownerOnly, sign), nf, "enrolled parent");
  assert.deepEqual(gate("provider", member("staff", "staff"), sign), { ok: true }, "staff");
  assert.deepEqual(gate("provider", ownerOnly, sign), { ok: true }, "owner");
  assert.deepEqual(gate("government", ownerOnly, sign), nf, "gov");
  assert.deepEqual(gate("admin", ownerOnly, sign), nf, "admin");
  assert.deepEqual(gate("support", ownerOnly, sign), nf, "support");
  assert.deepEqual(gate("provider", none, sign), nf, "provider of another centre");
  assert.deepEqual(
    decideHandbookAckAccess({ flagOn: false, appRole: "provider", ...ownerOnly, action: sign }),
    nf,
    "flag off",
  );
});

test("access table: team status list", () => {
  const list = { kind: "team_status" };
  assert.deepEqual(gate("provider", member("staff", "staff"), list), forbidden, "staff 403");
  assert.deepEqual(gate("provider", member("read_only", null), list), forbidden);
  assert.deepEqual(gate("provider", ownerOnly, list), { ok: true }, "owner 200");
  assert.deepEqual(gate("provider", member("owner", null), list), { ok: true });
  assert.deepEqual(
    gate("provider", member("manager", "manager"), list),
    { ok: true },
    "manager preset sees team status the same as the owner",
  );
  assert.deepEqual(
    gate("provider", member("manager", null), list),
    { ok: true },
    "legacy manager row with no preset",
  );
  assert.deepEqual(
    gate("provider", member("manager", "custom", { ...MANAGER_GRANTS, handbook: "none" }), list),
    forbidden,
    "an owner can lower one manager with a custom grant",
  );
  assert.deepEqual(gate("provider", member("staff", "lead"), list), forbidden, "lead 403");
  const granted = member("manager", "custom", { ...MANAGER_GRANTS, handbook: "view" });
  assert.deepEqual(gate("provider", granted, list), { ok: true }, "manager with handbook view");
  assert.deepEqual(
    gate("provider", member("staff", "custom", { handbook: "edit" }), list),
    forbidden,
    "only a manager can use the grant",
  );
  assert.deepEqual(
    gate("provider", granted, list, {
      config: { ...DEFAULT_HANDBOOK_ACK_ACCESS, managerTeamGrant: null },
    }),
    forbidden,
    "config can turn managers off",
  );
  assert.deepEqual(
    gate("provider", member("manager", "custom", { ...MANAGER_GRANTS, handbook: "none" }), list, {
      config: {
        ...DEFAULT_HANDBOOK_ACK_ACCESS,
        managerTeamGrant: { area: "documents", level: "view" },
      },
    }),
    { ok: true },
    "the grant is config, not hard-coded",
  );
  assert.deepEqual(
    gate("provider", member("manager", "manager"), list, {
      config: { ...DEFAULT_HANDBOOK_ACK_ACCESS, managerTeamGrant: null },
    }),
    forbidden,
    "config can still turn the manager preset off",
  );
  for (const role of ["guest", "parent", "government", "admin", "support", "support_lead"]) {
    assert.deepEqual(gate(role, ownerOnly, list), nf, role);
  }
});

test("access table: records and receipts are private to the person and the owner", () => {
  const record = (actorMemberId, recordMemberId = "mA") => ({
    kind: "record",
    recordMemberId,
    actorMemberId,
  });
  const staff = member("staff", "staff");
  assert.deepEqual(gate("provider", staff, record("mA")), { ok: true }, "own record");
  assert.deepEqual(gate("provider", staff, record("mB")), nf, "staff A asking for staff B: 404");
  assert.deepEqual(gate("provider", staff, record(null)), nf);
  assert.deepEqual(
    gate("provider", ownerOnly, record(null)),
    { ok: true },
    "owner opens any record",
  );
  const granted = member("manager", "custom", { ...MANAGER_GRANTS, handbook: "view" });
  assert.deepEqual(
    gate("provider", granted, record("mM")),
    nf,
    "manager never opens others by default",
  );
  assert.deepEqual(
    gate("provider", member("manager", "manager"), record("mM")),
    nf,
    "manager preset still does not open others' records by default",
  );
  assert.deepEqual(
    gate("provider", granted, record("mA", "mA")),
    { ok: true },
    "manager opens own",
  );
  assert.deepEqual(
    gate("provider", granted, record("mM"), {
      config: { ...DEFAULT_HANDBOOK_ACK_ACCESS, managerCanOpenRecords: true },
    }),
    { ok: true },
  );
  for (const role of ["guest", "parent", "government", "admin", "support"]) {
    assert.deepEqual(gate(role, ownerOnly, record("mA")), nf, role);
  }
});

test("reminder schedule: due −3, due, +7, +14 by default; config overrides; no duplicates", () => {
  assert.deepEqual(DEFAULT_HANDBOOK_REMINDERS, { offsetsDays: [-3, 0], repeatEveryDays: 7 });
  const base = {
    dueItemId: "due1",
    dueOn: "2026-12-10",
    closed: false,
    fromOn: "2026-12-01",
    throughOn: "2026-12-24",
  };
  const first = planHandbookReminders({ ...base, config: DEFAULT_HANDBOOK_REMINDERS });
  assert.deepEqual(
    first.map((row) => row.sendOn),
    ["2026-12-07", "2026-12-10", "2026-12-17", "2026-12-24"],
  );
  assert.ok(
    first.every((row) => row.channel === "in_app"),
    "in-app only",
  );
  assert.deepEqual(
    planHandbookReminders({ ...base, config: DEFAULT_HANDBOOK_REMINDERS, existing: first }),
    [],
    "second run",
  );
  assert.deepEqual(
    planHandbookReminders({
      ...base,
      fromOn: "2026-12-11",
      config: DEFAULT_HANDBOOK_REMINDERS,
    }).map((r) => r.sendOn),
    ["2026-12-17", "2026-12-24"],
  );
  assert.deepEqual(
    planHandbookReminders({ ...base, config: { offsetsDays: [-5], repeatEveryDays: null } }).map(
      (r) => r.sendOn,
    ),
    ["2026-12-05"],
    "owner setting",
  );
  assert.deepEqual(
    planHandbookReminders({ ...base, closed: true, config: DEFAULT_HANDBOOK_REMINDERS }),
    [],
  );
  assert.deepEqual(
    planHandbookReminders({ ...base, dueOn: "soon", config: DEFAULT_HANDBOOK_REMINDERS }),
    [],
  );
  assert.deepEqual(
    sanitizeReminderConfig({ offsetsDays: [0, -3, -3, 1.5, 500, "x"], repeatEveryDays: 0 }),
    {
      offsetsDays: [-3, 0],
      repeatEveryDays: null,
    },
  );
  assert.deepEqual(sanitizeReminderConfig(null), DEFAULT_HANDBOOK_REMINDERS);
});

test("retention: 7 years by default (HR-01 constant), override can only make it longer", () => {
  assert.equal(HANDBOOK_RETENTION_YEARS, 7);
  const signed = "2026-11-28T15:30:00Z";
  assert.equal(handbookAckRetentionEndsOn(signed), "2033-11-28");
  assert.equal(handbookAckRetentionEndsOn(signed, null), "2033-11-28");
  assert.equal(handbookAckRetentionEndsOn(signed, undefined), "2033-11-28");
  assert.equal(handbookAckRetentionEndsOn(signed, 0), "2033-11-28", "bad override uses the default");
  assert.equal(handbookAckRetentionEndsOn(signed, -5), "2033-11-28");
  assert.equal(handbookAckRetentionEndsOn(signed, 1.5), "2033-11-28");
  assert.equal(handbookAckRetentionEndsOn(signed, 30), "2033-11-28", "never shorter than 7 years");
  assert.equal(handbookAckRetentionEndsOn(signed, 3650), "2036-11-25", "a longer override wins");
  assert.equal(handbookAckRetentionEndsOn("2024-02-29T10:00:00Z"), "2031-03-01");
  assert.equal(handbookAckRetentionEndsOn("not a date"), null, "bad date: keep");
  const src = read("src/lib/staff-handbook-ack.ts");
  assert.doesNotMatch(src, /RETENTION[A-Z_]*\s*=/, "uses the HR-01 constant, no second one");
  assert.match(src, /handbookRetentionUntil/);
  assert.match(src, /Staff read and sign on their own staff page/);
  assert.match(src, /not on `desk=employees`/);
});

test("receipt data: the footer hash equals content_sha256 in the DB", async () => {
  const sections = withHandbookFooter([
    {
      key: "welcome",
      title_en: "Welcome",
      title_fr: "Bienvenue",
      body_en: "Hi.",
      body_fr: "Bonjour.",
    },
  ]);
  const sha = await handbookContentSha256(sections);
  const version = {
    id: "v3",
    version: { major: 3, minor: 0 },
    changeType: "major",
    contentSha256: sha,
  };
  const record = ack(version, "m1", { ipHashPrefix: "abcd1234abcd1234" });
  const build = (language, extra = {}) =>
    buildHandbookAckReceipt({
      record,
      version,
      centreName: "Little Oaks",
      changeNote: "New hours.",
      sections,
      language,
      timeZone: "America/Winnipeg",
      ...extra,
    });
  const en = build("en");
  assert.equal(en.ok, true);
  assert.equal(en.receipt.contentSha256, sha);
  assert.equal(en.receipt.contentSha256, record.contentSha256);
  assert.equal(en.receipt.signedAtUtc, "2026-11-28 15:30 UTC");
  assert.equal(en.receipt.timeZone, "America/Winnipeg");
  assert.equal(
    en.receipt.signedAtLocal,
    new Intl.DateTimeFormat("en-CA", {
      dateStyle: "long",
      timeStyle: "short",
      timeZone: "America/Winnipeg",
    }).format(NOW),
    "local time uses the centre's zone, not the machine's",
  );
  assert.match(build("en", { timeZone: "UTC" }).receipt.signedAtLocal, /3:30/);
  assert.equal(en.receipt.versionLabel, "v3.0");
  assert.deepEqual(
    en.receipt.sections,
    [{ title: "Welcome", body: "Hi." }],
    "footer section not repeated in the text",
  );
  assert.equal(en.receipt.advisorNote, HANDBOOK_FOOTER_EN);
  assert.equal(en.receipt.ipHashPrefix, "abcd1234abcd1234");
  const fr = build("fr");
  assert.equal(fr.receipt.title, "Attestation de lecture du guide");
  assert.deepEqual(fr.receipt.sections, [{ title: "Bienvenue", body: "Bonjour." }]);
  assert.match(build("fr", { timeZone: "UTC" }).receipt.signedAtLocal, /15 h 30/);
  assert.deepEqual(build("en", { record: { ...record, contentSha256: "f".repeat(64) } }), {
    ok: false,
    error: "hash_mismatch",
  });
  assert.deepEqual(build("en", { record: { ...record, status: "rejected" } }), {
    ok: false,
    error: "not_signed",
  });
  const text = JSON.stringify([en.receipt, fr.receipt]);
  assert.doesNotMatch(text, /legal|binding|juridique|légal|valide/i);
});
