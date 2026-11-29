import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { productFlagRows } from "../src/lib/admin-feature-registry.ts";
import { ACCESS_NOT_FOUND } from "../src/lib/access-control.ts";
import { PROVINCE_CODES } from "../src/lib/curriculum/pack.ts";
import { codeOfConductEnabled } from "../src/lib/features.ts";
import { FEATURE_FLAG_CATALOG, FEATURE_FLAG_KEYS, FLAG_DEFAULTS } from "../src/lib/flags.ts";
import { buildHandbookAcknowledgement } from "../src/lib/staff-handbook-ack.ts";
import { HANDBOOK_FOOTER_EN, HANDBOOK_FOOTER_FR } from "../src/lib/staff-handbook.ts";
import {
  CODE_OF_CONDUCT_FLAG,
  CONDUCT_CHECK_LAW,
  CONDUCT_STARTER_SECTIONS,
  DEFAULT_CODE_OF_CONDUCT_CONFIG,
  addMonthsClamped,
  conductMemberChip,
  conductStarterTemplate,
  conductRetentionUntil,
  conductTemplateForCentre,
  createStubConductNotifier,
  decideConductAccess,
  decideConductAdmin,
  decideConductOnboardingBlock,
  defaultConductProvinceRefs,
  dispatchConductDeliveries,
  findConductFields,
  nextConductDueOn,
  planConductCycleDueItems,
  planConductDeliveries,
  renderConductTemplate,
  sanitizeConductConfig,
  sanitizeConductProvinceRef,
  sanitizeCycleMonths,
} from "../src/lib/staff-code-of-conduct.ts";
import { MANAGER_GRANTS, STAFF_AREA_DENIED } from "../src/lib/staff-permissions.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const SRC = read("src/lib/staff-code-of-conduct.ts");

test("FEATURE_CODE_OF_CONDUCT is registered, off by default and needs the handbook flag", () => {
  assert.equal(CODE_OF_CONDUCT_FLAG, "FEATURE_CODE_OF_CONDUCT");
  assert.ok(FEATURE_FLAG_KEYS.includes("FEATURE_CODE_OF_CONDUCT"));
  assert.equal(FLAG_DEFAULTS.FEATURE_CODE_OF_CONDUCT, false);
  assert.equal(
    FEATURE_FLAG_CATALOG.find((row) => row.key === "FEATURE_CODE_OF_CONDUCT")?.defaultOn,
    false,
  );
  assert.equal(
    productFlagRows().find((row) => row.key === "FEATURE_CODE_OF_CONDUCT")?.category,
    "daycare",
  );
  assert.equal(codeOfConductEnabled({}), false);
  assert.equal(
    codeOfConductEnabled({ FEATURE_CODE_OF_CONDUCT: "1" }),
    false,
    "handbook flag still off",
  );
  assert.equal(
    codeOfConductEnabled({ FEATURE_CODE_OF_CONDUCT: "1", FEATURE_STAFF_HANDBOOK: "1" }),
    true,
  );
  assert.match(read(".env.example"), /^FEATURE_CODE_OF_CONDUCT=0$/m);
  assert.match(
    read("docs/flags.md"),
    /`FEATURE_CODE_OF_CONDUCT` \| no \| Default \*\*off\*\*\. Off\. No code of conduct, no onboarding block, no chip\. Nothing is sent\./,
  );
});

// ---------------------------------------------------------------------------
// Province placeholders
// ---------------------------------------------------------------------------

const ref = (province, extra = {}) =>
  sanitizeConductProvinceRef({
    province,
    childProtectionStatuteEn: `Sample Statute EN (${province})`,
    childProtectionStatuteFr: `Loi type FR (${province})`,
    statuteUrl: `https://example.ca/${province}`,
    eceCollegeCodeEn: "",
    eceCollegeCodeFr: "",
    status: "confirmed",
    checkedOn: "2026-11-01",
    ...extra,
  });
const render = (province, provinceRef) =>
  renderConductTemplate({
    template: conductStarterTemplate(),
    provinceRef,
    province,
    centreName: "Little Oaks",
  });
const body = (rendered, key, language) =>
  rendered.sections.find((row) => row.key === key)[language === "fr" ? "body_fr" : "body_en"];

test("all 13 province rows start blank and placeholder; no statute name is in the code", () => {
  const rows = defaultConductProvinceRefs();
  assert.deepEqual(
    rows.map((row) => row.province),
    [...PROVINCE_CODES],
  );
  assert.ok(rows.every((row) => row.status === "placeholder" && !row.childProtectionStatuteEn));
  assert.doesNotMatch(
    SRC,
    /Child, Youth and Family|Child and Family Services Act|O\. Reg|College of Early/i,
  );
  assert.equal(
    sanitizeConductProvinceRef({ province: "ZZ" }),
    null,
    "provinces and territories only",
  );
  assert.equal(sanitizeConductProvinceRef({ province: "on", status: "yes" }).status, "placeholder");
  assert.equal(
    sanitizeConductProvinceRef({ province: "MB", statuteUrl: "javascript:x" }).statuteUrl,
    null,
  );
});

test("a placeholder row shows no statute text, only the check-current-law line, EN and FR", () => {
  for (const provinceRef of [null, ref("MB", { status: "placeholder" })]) {
    const out = render("MB", provinceRef);
    assert.match(body(out, "duty-to-report", "en"), /Verify for your province$/);
    assert.match(
      body(out, "duty-to-report", "fr"),
      /À vérifier pour votre province$/,
    );
    assert.doesNotMatch(JSON.stringify(out.sections), /Sample Statute|Loi type/);
    assert.deepEqual(out.conductPlaceholders, ["child_protection_statute", "ece_college_code"]);
    assert.deepEqual(out.links, []);
  }
  const blank = render(
    "ON",
    ref("ON", { childProtectionStatuteEn: "", childProtectionStatuteFr: "" }),
  );
  assert.match(body(blank, "duty-to-report", "en"), /Verify for your province/, "confirmed but blank");
  assert.equal(CONDUCT_CHECK_LAW.fr, "À vérifier pour votre province");
});

test("a confirmed MB, ON, QC (FR), BC or AB row shows the statute name in the right language", () => {
  for (const province of ["MB", "ON", "QC", "BC", "AB"]) {
    const out = render(province, ref(province));
    assert.match(
      body(out, "duty-to-report", "en"),
      new RegExp(`Verify for your province — Sample Statute EN \\(${province}\\)\\.`),
    );
    assert.match(
      body(out, "duty-to-report", "fr"),
      new RegExp(`À vérifier pour votre province — Loi type FR \\(${province}\\)\\.`),
    );
    assert.doesNotMatch(
      body(out, "duty-to-report", "fr"),
      /Sample Statute/,
      "no English name in French text",
    );
    assert.deepEqual(out.conductPlaceholders, ["ece_college_code"]);
    assert.equal(out.links[0].url, `https://example.ca/${province}`);
  }
  assert.equal(render("QC", ref("QC")).language, "fr", "Quebec is French first");
  const college = render(
    "ON",
    ref("ON", { eceCollegeCodeEn: "Sample Code", eceCollegeCodeFr: "Code type" }),
  );
  assert.match(body(college, "ece-college", "en"), /also follow: Sample Code\./);
  assert.match(body(college, "ece-college", "fr"), /suivez aussi : Code type\./);
  assert.deepEqual(college.conductPlaceholders, []);
});

test("the starter template covers the MVP sections and always ends with the advisor footer", () => {
  assert.deepEqual(
    CONDUCT_STARTER_SECTIONS.map((row) => row.key),
    [
      "guidance",
      "duty-to-report",
      "confidentiality",
      "phones-photos",
      "social-gifts-babysitting",
      "drugs-alcohol",
      "anti-harassment",
      "ece-college",
    ],
  );
  assert.ok(CONDUCT_STARTER_SECTIONS.every((row) => row.title_fr && row.body_fr && row.body_en));
  assert.equal(conductStarterTemplate().status, "placeholder");
  assert.equal(conductStarterTemplate().kind, "code_of_conduct");
  assert.match(conductStarterTemplate().editorNote.en, /Editable starter/);
  assert.match(conductStarterTemplate().editorNote.fr, /Modèle modifiable/);
  const out = render("NS", null);
  assert.equal(out.sections.at(-1).body_en, HANDBOOK_FOOTER_EN);
  assert.equal(out.sections.at(-1).body_fr, HANDBOOK_FOOTER_FR);
  assert.match(body(out, "duty-to-report", "en"), /Tell Little Oaks too/);
  assert.deepEqual(out.unresolved, []);
  assert.doesNotMatch(
    SRC,
    /lawyer-reviewed|legal advice|at-will|\b(US|U\.S\.|the) states\b|state law|\$\d|free forever/i,
  );
});

test("who writes the template is config: Admin master by default, blank start for owner-only", () => {
  const adminRow = { kind: "code_of_conduct", province: "MB", sections: [], version: 3 };
  const handbookRow = { kind: "handbook", province: null, sections: [], version: 1 };
  const config = DEFAULT_CODE_OF_CONDUCT_CONFIG;
  assert.equal(
    conductTemplateForCentre({ templates: [handbookRow, adminRow], province: "MB", config }),
    adminRow,
  );
  assert.equal(
    conductTemplateForCentre({ templates: [handbookRow], province: "MB", config }).status,
    "placeholder",
  );
  assert.equal(
    conductTemplateForCentre({
      templates: [adminRow],
      province: "MB",
      config: { ...config, templateAuthor: "owner_only" },
    }),
    null,
  );
});

// ---------------------------------------------------------------------------
// Cycle job
// ---------------------------------------------------------------------------

test("cycle length is config (1–36, default 12) and a Feb 29 anniversary lands on Feb 28", () => {
  assert.equal(sanitizeCycleMonths(undefined), 12);
  assert.equal(sanitizeCycleMonths(0), 12);
  assert.equal(sanitizeCycleMonths(37), 12);
  assert.equal(sanitizeCycleMonths(36), 36);
  assert.equal(sanitizeCycleMonths("6"), 6);
  assert.equal(addMonthsClamped("2024-02-29", 12), "2025-02-28");
  assert.equal(addMonthsClamped("2024-02-29", 48), "2028-02-29");
  assert.equal(addMonthsClamped("2026-01-31", 1), "2026-02-28");
  assert.equal(addMonthsClamped("2026-11-15", 2), "2027-01-15");
  assert.equal(nextConductDueOn("2024-02-29", 12), "2025-02-28");
  assert.equal(nextConductDueOn("2026-03-10", 6), "2026-09-10");
  assert.equal(nextConductDueOn(null, 12), null);
});

test("the cycle job is idempotent and skips owners, inactive members and open items", () => {
  const members = [
    { memberId: "leap", role: "staff", active: true, lastSignedOn: "2024-02-29" },
    { memberId: "new", role: "staff", active: true, lastSignedOn: null },
    { memberId: "fresh", role: "staff", active: true, lastSignedOn: "2025-01-10" },
    { memberId: "boss", role: "owner", active: true, lastSignedOn: null },
    { memberId: "gone", role: "staff", active: false, lastSignedOn: null },
    { memberId: "open", role: "manager", active: true, lastSignedOn: null },
  ];
  const config = { cycleMonths: 12, createDaysBefore: 0 };
  const existing = [{ memberId: "open", dueOn: "2025-02-01", closed: false }];
  const first = planConductCycleDueItems({
    versionId: "c1",
    today: "2025-02-28",
    members,
    existing,
    config,
  });
  assert.deepEqual(first, [
    { versionId: "c1", memberId: "leap", dueOn: "2025-02-28", reason: "cycle" },
    { versionId: "c1", memberId: "new", dueOn: "2025-02-28", reason: "onboarding" },
  ]);
  const again = planConductCycleDueItems({
    versionId: "c1",
    today: "2025-02-28",
    members,
    existing: [...existing, ...first.map((row) => ({ ...row, closed: false }))],
    config,
  });
  assert.deepEqual(again, [], "second run adds nothing");
  const closedSameDay = planConductCycleDueItems({
    versionId: "c1",
    today: "2025-02-28",
    members,
    existing: [...existing, ...first.map((row) => ({ ...row, closed: true }))],
    config,
  });
  assert.deepEqual(closedSameDay, [], "an item already made for that date is not made again");
  const early = planConductCycleDueItems({
    versionId: "c1",
    today: "2024-12-12",
    members: [members[2]],
    existing: [],
    config: { cycleMonths: 12, createDaysBefore: 30 },
  });
  assert.deepEqual(early, [], "more than 30 days before the anniversary: nothing yet");
  const lead = planConductCycleDueItems({
    versionId: "c1",
    today: "2025-12-12",
    members: [members[2]],
    existing: [],
    config: { cycleMonths: 12, createDaysBefore: 30 },
  });
  assert.deepEqual(
    lead.map((row) => row.dueOn),
    ["2026-01-10"],
    "lead days are config",
  );
});

// ---------------------------------------------------------------------------
// Chip
// ---------------------------------------------------------------------------

const V1 = {
  id: "c1",
  version: { major: 1, minor: 0 },
  changeType: "major",
  contentSha256: "a".repeat(64),
};
const V2 = {
  id: "c2",
  version: { major: 2, minor: 0 },
  changeType: "major",
  contentSha256: "b".repeat(64),
};
const signed = (version, at, memberId = "m1") =>
  buildHandbookAcknowledgement({
    id: `ack-${version.id}`,
    version,
    memberId,
    userId: "u1",
    daycareId: "d1",
    typedName: "Sam Lee",
    locale: "en",
    now: new Date(at),
  });
const chip = (extra) =>
  conductMemberChip({
    memberId: "m1",
    versions: [V1],
    acknowledgements: [],
    today: "2026-11-28",
    timeZone: "America/Winnipeg",
    cycleMonths: 12,
    language: "en",
    ...extra,
  });

test("chip: Signed Nov 2026 / Due Dec 10 / Overdue / Not signed yet, EN and FR", () => {
  const recent = [signed(V1, "2026-11-05T15:00:00Z")];
  assert.equal(chip({ acknowledgements: recent }).label, "Signed Nov 2026");
  assert.equal(chip({ acknowledgements: recent, language: "fr" }).label, "Signé en nov. 2026");
  assert.equal(chip({ dueOn: "2026-12-10" }).label, "Due Dec 10");
  assert.equal(chip({ dueOn: "2026-12-10", language: "fr" }).label, "À signer d’ici le 10 déc.");
  assert.equal(chip({ dueOn: "2026-11-20" }).state, "overdue");
  assert.equal(chip({ dueOn: "2026-11-20", language: "fr" }).label, "En retard");
  assert.equal(chip({}).label, "Not signed yet");
  const old = [signed(V1, "2025-11-10T15:00:00Z")];
  assert.deepEqual(
    [chip({ acknowledgements: old }).state, chip({ acknowledgements: old }).dueOn],
    ["overdue", "2026-11-10"],
    "the cycle ran out",
  );
  assert.equal(chip({ acknowledgements: old, cycleMonths: 24 }).state, "signed", "cycle is config");
  assert.equal(
    chip({ versions: [V1, V2], acknowledgements: recent, dueOn: "2026-12-10" }).state,
    "due",
    "a major change needs signing again",
  );
  const lateNight = [signed(V1, "2025-12-01T04:00:00Z")];
  assert.equal(
    chip({ acknowledgements: lateNight }).signedOn,
    "2025-11-30",
    "local date in the centre's zone",
  );
});

// ---------------------------------------------------------------------------
// Onboarding block
// ---------------------------------------------------------------------------

const block = (extra = {}) =>
  decideConductOnboardingBlock({
    flagOn: true,
    handbookFlagOn: true,
    appRole: "provider",
    ownsTarget: false,
    membershipRole: "staff",
    hasPublishedCode: true,
    signedThisCycle: false,
    path: "/provider",
    isDeskLanding: true,
    isSignScreen: false,
    config: DEFAULT_CODE_OF_CONDUCT_CONFIG,
    ...extra,
  });

test("onboarding block: owner never, unsigned staff yes, signed staff no, and nobody is trapped", () => {
  assert.deepEqual(block(), { blocked: true, redirectTo: "/provider?desk=shift" });
  assert.deepEqual(block({ membershipRole: "manager" }).blocked, true);
  assert.deepEqual(block({ signedThisCycle: true }), { blocked: false });
  assert.deepEqual(block({ ownsTarget: true }), { blocked: false });
  assert.deepEqual(block({ ownsTarget: true, membershipRole: null }), { blocked: false });
  assert.deepEqual(block({ membershipRole: "owner" }), { blocked: false });
  assert.deepEqual(block({ flagOn: false }), { blocked: false });
  assert.deepEqual(block({ handbookFlagOn: false }), { blocked: false });
  assert.deepEqual(block({ hasPublishedCode: false }), { blocked: false });
  assert.deepEqual(block({ isSignScreen: true }), { blocked: false });
  for (const role of ["parent", "admin", "government", "guest", null]) {
    assert.deepEqual(block({ appRole: role }), { blocked: false }, String(role));
  }
  for (const path of ["/sign-out", "/help", "/help/staff", "/language", "/fr/help?x=1"]) {
    assert.deepEqual(block({ path, isDeskLanding: false }), { blocked: false }, path);
  }
  assert.deepEqual(
    block({ path: "/provider/leads", isDeskLanding: false }),
    { blocked: false },
    "MVP: landing only",
  );
  const wide = sanitizeConductConfig({
    blockScope: "all_provider_routes",
    signPath: "/provider/conduct",
  });
  assert.deepEqual(block({ path: "/provider/leads", isDeskLanding: false, config: wide }), {
    blocked: true,
    redirectTo: "/provider?desk=shift",
  });
  assert.deepEqual(block({ path: "/help", isDeskLanding: false, config: wide }), {
    blocked: false,
  });
  assert.equal(
    sanitizeConductConfig({ signPath: "https://evil.example" }).signPath,
    DEFAULT_CODE_OF_CONDUCT_CONFIG.signPath,
  );
  assert.equal(
    sanitizeConductConfig({ signPath: "//evil.example" }).signPath,
    DEFAULT_CODE_OF_CONDUCT_CONFIG.signPath,
  );
});

test("retention uses the seven-year handbook policy, while cycle and reminders remain configurable", () => {
  assert.equal(DEFAULT_CODE_OF_CONDUCT_CONFIG.retentionYears, 7);
  assert.equal(sanitizeConductConfig({ retentionDays: 730, retentionYears: 2 }).retentionYears, 7);
  assert.equal(conductRetentionUntil("2028-02-29")?.toISOString(), "2035-03-01T00:00:00.000Z");
  assert.equal(sanitizeConductConfig({ cycleMonths: 18 }).cycleMonths, 18);
  assert.equal(sanitizeConductConfig({ managerCanEdit: false }).managerCanEdit, false);
  assert.deepEqual(
    sanitizeConductConfig({ reminders: { offsetsDays: [-7], repeatEveryDays: null } }).reminders,
    {
      offsetsDays: [-7],
      repeatEveryDays: null,
    },
  );
});

// ---------------------------------------------------------------------------
// Role table
// ---------------------------------------------------------------------------

const nf = { ok: false, status: 404, error: ACCESS_NOT_FOUND };
const forbidden = { ok: false, status: 403, error: STAFF_AREA_DENIED };
const ok = { ok: true };
const ownerOnly = { ownsTarget: true, membership: null };
const none = { ownsTarget: false, membership: null };
const member = (role, preset, permissions = null) => ({
  ownsTarget: false,
  membership: { daycareId: "d1", role, preset, permissions },
});
const gate = (appRole, actor, action, extra = {}) =>
  decideConductAccess({
    flagOn: true,
    handbookFlagOn: true,
    appRole,
    ...actor,
    action,
    config: DEFAULT_CODE_OF_CONDUCT_CONFIG,
    ...extra,
  });
const ACTIONS = {
  edit: { kind: "edit" },
  distribute: { kind: "distribute" },
  read: { kind: "read" },
  sign: { kind: "sign" },
  team: { kind: "team_status" },
  own: { kind: "record", recordMemberId: "m1", actorMemberId: "m1" },
  other: { kind: "record", recordMemberId: "m2", actorMemberId: "m1" },
};

test("role table: guests, parents, Government, Admin and support get 404 on every centre action", () => {
  for (const role of ["guest", null, "parent", "government", "admin", "support"]) {
    for (const [name, action] of Object.entries(ACTIONS)) {
      assert.deepEqual(gate(role, ownerOnly, action), nf, `${role} ${name}`);
    }
  }
  for (const action of Object.values(ACTIONS)) {
    assert.deepEqual(gate("provider", none, action), nf, "provider of another centre");
    assert.deepEqual(gate("provider", ownerOnly, action, { flagOn: false }), nf, "flag off");
    assert.deepEqual(
      gate("provider", ownerOnly, action, { handbookFlagOn: false }),
      nf,
      "handbook flag off",
    );
  }
});

test("role table: staff read and sign their own, never edit; owner does everything", () => {
  const staff = member("staff", "staff");
  assert.deepEqual(gate("provider", staff, ACTIONS.read), ok);
  assert.deepEqual(gate("provider", staff, ACTIONS.sign), ok);
  assert.deepEqual(gate("provider", staff, ACTIONS.own), ok);
  assert.deepEqual(gate("provider", staff, ACTIONS.edit), forbidden);
  assert.deepEqual(gate("provider", staff, ACTIONS.distribute), forbidden);
  assert.deepEqual(gate("provider", staff, ACTIONS.team), forbidden);
  assert.deepEqual(
    gate("provider", staff, ACTIONS.other),
    nf,
    "someone else's record stays hidden",
  );
  for (const action of Object.values(ACTIONS)) {
    assert.deepEqual(gate("provider", ownerOnly, action), ok);
    assert.deepEqual(gate("provider", member("owner", null), action), ok);
  }
});

test("role table: a manager can edit and see team status by default, subject to owner grants", () => {
  const plain = member("manager", "manager");
  const granted = member("manager", "custom", { ...MANAGER_GRANTS, handbook: "edit" });
  assert.deepEqual(gate("provider", plain, ACTIONS.edit), ok);
  assert.deepEqual(gate("provider", plain, ACTIONS.distribute), ok);
  assert.deepEqual(gate("provider", plain, ACTIONS.team), ok);
  const lowered = member("manager", "custom", { ...MANAGER_GRANTS, handbook: "none" });
  assert.deepEqual(gate("provider", lowered, ACTIONS.edit), forbidden);
  assert.deepEqual(gate("provider", lowered, ACTIONS.distribute), forbidden);
  assert.deepEqual(gate("provider", lowered, ACTIONS.team), forbidden);
  assert.deepEqual(gate("provider", granted, ACTIONS.edit), ok);
  const off = { config: { ...DEFAULT_CODE_OF_CONDUCT_CONFIG, managerCanEdit: false } };
  assert.deepEqual(gate("provider", granted, ACTIONS.edit, off), forbidden, "config turns it off");
  assert.deepEqual(gate("provider", ownerOnly, ACTIONS.edit, off), ok, "owner is not affected");
  assert.deepEqual(gate("parent", granted, ACTIONS.edit, off), nf);
  assert.deepEqual(gate("provider", granted, ACTIONS.team), ok, "edit grant includes view");
  assert.deepEqual(gate("provider", granted, ACTIONS.other), nf, "records stay private by default");
});

test("Admin keeps master templates only", () => {
  assert.deepEqual(decideConductAdmin({ flagOn: true, appRole: "admin" }), ok);
  assert.deepEqual(decideConductAdmin({ flagOn: false, appRole: "admin" }), nf);
  for (const role of ["provider", "parent", "government", "support", "guest"]) {
    assert.deepEqual(decideConductAdmin({ flagOn: true, appRole: role }), nf, role);
  }
});

// ---------------------------------------------------------------------------
// Parent payloads
// ---------------------------------------------------------------------------

test("parent payload scan: no code of conduct or chip fields reach parents", () => {
  const c = chip({ dueOn: "2026-12-10" });
  assert.deepEqual(
    findConductFields({ child: { name: "Ava" }, centre: { name: "Little Oaks" } }),
    [],
  );
  assert.deepEqual(findConductFields({ staff: [{ name: "Sam", conductChip: c }] }), [
    "$.staff[0].conductChip",
  ]);
  assert.deepEqual(findConductFields({ docs: [{ kind: "code_of_conduct" }] }), ["$.docs[0].kind"]);
  const parentFiles = [
    ...readdirSync(new URL("../src/lib/server/", import.meta.url))
      .filter((name) => name.startsWith("parent"))
      .map((name) => `src/lib/server/${name}`),
    ...readdirSync(new URL("../src/routes/", import.meta.url))
      .filter((name) => name.startsWith("parent"))
      .map((name) => `src/routes/${name}`),
  ];
  assert.ok(parentFiles.length > 5);
  for (const path of parentFiles) {
    assert.doesNotMatch(
      read(path),
      /staff-code-of-conduct|code_?of_?conduct|conductChip|conductMemberChip/i,
      path,
    );
  }
});

// ---------------------------------------------------------------------------
// Notices: stub only (HR-02)
// ---------------------------------------------------------------------------

test("notices are a stub: one record per selected recipient, only selected, and nothing is sent", async () => {
  const realFetch = globalThis.fetch;
  const network = [];
  globalThis.fetch = (...args) => {
    network.push(args);
    throw new Error("network must not be used");
  };
  try {
    const deliveries = planConductDeliveries({
      kind: "cycle_due",
      selectedMemberIds: ["m1", "m2", "m2", "gone"],
      activeMemberIds: ["m1", "m2", "m3"],
    });
    assert.deepEqual(
      deliveries.map((row) => row.memberId),
      ["m1", "m2"],
    );
    assert.ok(deliveries.every((row) => row.channel === "in_app" && row.status === "stub"));
    const spy = createStubConductNotifier();
    assert.equal(await dispatchConductDeliveries(deliveries, spy), 2);
    assert.deepEqual(spy.delivered, deliveries);
    assert.equal(
      await dispatchConductDeliveries(
        planConductDeliveries({ kind: "reminder", selectedMemberIds: [], activeMemberIds: ["m1"] }),
      ),
      0,
    );
    assert.equal(
      await dispatchConductDeliveries(deliveries),
      2,
      "the default notifier is the stub",
    );
    assert.equal(network.length, 0, "no mailer, SMS or HTTP call");
  } finally {
    globalThis.fetch = realFetch;
  }
  assert.doesNotMatch(SRC, /from "(\.\/server|@\/lib\/server|kysely|pg|node:|resend|twilio)/);
  assert.doesNotMatch(SRC, /sendSms|sendEmail|sendMail|fetch\(/);
});
