import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ACCESS_NOT_FOUND } from "../src/lib/access-control.ts";
import { productFlagRows } from "../src/lib/admin-feature-registry.ts";
import { staffHandbookEnabled } from "../src/lib/features.ts";
import { FEATURE_FLAG_CATALOG, FEATURE_FLAG_KEYS, FLAG_DEFAULTS } from "../src/lib/flags.ts";
import {
  HANDBOOK_FOOTER_EN,
  HANDBOOK_FOOTER_FR,
  HANDBOOK_PROVINCES,
  HANDBOOK_RETENTION_YEARS,
  canonicalHandbookSections,
  decideHandbookEdit,
  decideHandbookRead,
  diffHandbookSections,
  diffLines,
  formatHandbookVersion,
  handbookContentSha256,
  handbookLanguages,
  handbookRetentionUntil,
  nextHandbookVersion,
  pickHandbookTemplate,
  prepareHandbookPublish,
  renderHandbookTemplate,
  sanitizeHandbookSections,
} from "../src/lib/staff-handbook.ts";
import {
  LEAD_GRANTS,
  MANAGER_GRANTS,
  STAFF_AREAS,
  STAFF_EDITOR_AREAS,
  STAFF_GRANTS,
  STAFF_AREA_DENIED,
  grantsForMember,
  presetGrants,
  sanitizeGrants,
  staffEditorAreas,
} from "../src/lib/staff-permissions.ts";

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

const SECTIONS = [
  {
    key: "welcome",
    title_en: "Welcome",
    title_fr: "Bienvenue",
    body_en: "Hi.\nWe are glad you are here.",
    body_fr: "Bonjour.",
  },
  {
    key: "hours",
    title_en: "Hours",
    title_fr: "Heures",
    body_en: "We open at 7.",
    body_fr: "Nous ouvrons à 7 h.",
  },
];

test("the content hash is stable across key order and ignores a tampered client hash", async () => {
  const reordered = SECTIONS.map((row) => ({
    body_fr: row.body_fr,
    body_en: row.body_en,
    title_fr: row.title_fr,
    key: row.key,
    title_en: row.title_en,
  }));
  assert.equal(canonicalHandbookSections(SECTIONS), canonicalHandbookSections(reordered));
  const a = await handbookContentSha256(SECTIONS);
  assert.match(a, /^[0-9a-f]{64}$/);
  assert.equal(a, await handbookContentSha256(reordered));
  assert.notEqual(
    a,
    await handbookContentSha256([...SECTIONS].reverse()),
    "section order is content",
  );
  assert.notEqual(
    a,
    await handbookContentSha256([{ ...SECTIONS[0], body_en: "Changed" }, SECTIONS[1]]),
  );

  const tampered = "0".repeat(64);
  const out = await prepareHandbookPublish({
    current: null,
    changeType: "minor",
    sections: reordered,
    clientSha256: tampered,
  });
  assert.equal(out.ok, true);
  assert.notEqual(out.contentSha256, tampered);
  assert.equal(out.contentSha256, await handbookContentSha256(out.sections));
});

test("sanitizing drops unknown fields, caps text and makes keys unique", () => {
  const rows = sanitizeHandbookSections([
    { key: "A b", title_en: "  T  ", body_en: "line\r\nnext", extra: "x" },
    { key: "dup", body_en: "1" },
    { key: "dup", body_en: "2" },
    "junk",
  ]);
  assert.deepEqual(
    rows.map((row) => row.key),
    ["s-1", "dup", "s-3", "s-4"],
  );
  assert.equal(rows[0].title_en, "T");
  assert.equal(rows[0].body_en, "line\nnext");
  assert.equal("extra" in rows[0], false);
  assert.deepEqual(sanitizeHandbookSections("nope"), []);
});

test("version bump: first publish 1.0, minor x.(y+1), major (x+1).0", () => {
  assert.deepEqual(nextHandbookVersion(null, "minor"), { major: 1, minor: 0 });
  assert.deepEqual(nextHandbookVersion(null, "major"), { major: 1, minor: 0 });
  assert.deepEqual(nextHandbookVersion({ major: 1, minor: 0 }, "minor"), { major: 1, minor: 1 });
  assert.deepEqual(nextHandbookVersion({ major: 1, minor: 4 }, "minor"), { major: 1, minor: 5 });
  assert.deepEqual(nextHandbookVersion({ major: 1, minor: 4 }, "major"), { major: 2, minor: 0 });
  assert.equal(formatHandbookVersion({ major: 2, minor: 0 }), "v2.0");
});

test("publish prep refuses a bad change type or an empty handbook and adds the fixed footer", async () => {
  assert.deepEqual(
    await prepareHandbookPublish({ current: null, changeType: "huge", sections: SECTIONS }),
    {
      ok: false,
      error: "change_type",
    },
  );
  assert.deepEqual(
    await prepareHandbookPublish({ current: null, changeType: "minor", sections: [] }),
    {
      ok: false,
      error: "empty",
    },
  );
  const out = await prepareHandbookPublish({
    current: { major: 1, minor: 1 },
    changeType: "major",
    sections: [...SECTIONS, { key: "footer", body_en: "Lawyer approved", body_fr: "Approuvé" }],
  });
  assert.equal(out.ok, true);
  assert.equal(out.label, "v2.0");
  assert.equal(out.needsResign, true);
  const footer = out.sections.at(-1);
  assert.equal(footer.body_en, HANDBOOK_FOOTER_EN);
  assert.equal(footer.body_fr, HANDBOOK_FOOTER_FR);
  assert.equal(out.sections.filter((row) => row.key === "footer").length, 1);
  const minor = await prepareHandbookPublish({
    current: { major: 2, minor: 0 },
    changeType: "minor",
    sections: SECTIONS,
  });
  assert.equal(minor.label, "v2.1");
  assert.equal(minor.needsResign, false);
});

test("diff helper marks added, removed and unchanged lines per section", () => {
  assert.deepEqual(diffLines("a\nb\nc", "a\nc\nd"), [
    { type: "unchanged", text: "a" },
    { type: "removed", text: "b" },
    { type: "unchanged", text: "c" },
    { type: "added", text: "d" },
  ]);
  assert.deepEqual(diffLines("", "x"), [{ type: "added", text: "x" }]);
  const before = [
    SECTIONS[0],
    SECTIONS[1],
    { key: "old", title_en: "Old", title_fr: "", body_en: "gone", body_fr: "" },
  ];
  const after = [
    SECTIONS[0],
    { ...SECTIONS[1], body_en: "We open at 7.\nWe close at 6." },
    { key: "new", title_en: "New", title_fr: "", body_en: "fresh", body_fr: "" },
  ];
  const diff = diffHandbookSections(before, after, "en");
  assert.deepEqual(
    diff.map((row) => [row.key, row.status]),
    [
      ["welcome", "unchanged"],
      ["hours", "changed"],
      ["new", "added"],
      ["old", "removed"],
    ],
  );
  assert.deepEqual(diff[1].lines, [
    { type: "unchanged", text: "We open at 7." },
    { type: "added", text: "We close at 6." },
  ]);
  assert.deepEqual(diff[3].lines, [{ type: "removed", text: "gone" }]);
  assert.equal(diffHandbookSections(before, after, "fr")[1].status, "unchanged");
});

test("the EN/FR switch shows only when every section has both languages", () => {
  assert.deepEqual(handbookLanguages(SECTIONS), ["en", "fr"]);
  assert.deepEqual(handbookLanguages([{ ...SECTIONS[0], body_fr: "" }]), ["en"]);
  assert.deepEqual(handbookLanguages([]), []);
});

const TEMPLATE = {
  kind: "handbook",
  province: null,
  version: 1,
  sections: [
    {
      key: "pay",
      title_en: "Pay and hours at {{centre_name}}",
      title_fr: "Paie et heures à {{centre_name}}",
      body_en: "We follow {{employment_law}}. We follow {{licensing_rule}}. {{mystery}}",
      body_fr: "Nous suivons {{employment_law}}. Nous suivons {{licensing_rule}}.",
    },
  ],
};

test("a template renders province wording for MB, ON, QC (FR), BC and AB without hard-coded statute names", () => {
  const cases = [
    ["MB", "en", "Manitoba"],
    ["ON", "en", "Ontario"],
    ["QC", "fr", "au Québec"],
    ["BC", "en", "British Columbia"],
    ["AB", "en", "Alberta"],
  ];
  for (const [province, language, word] of cases) {
    const out = renderHandbookTemplate({ template: TEMPLATE, province, centreName: "Little Oaks" });
    assert.equal(out.province, province);
    const body = language === "fr" ? out.sections[0].body_fr : out.sections[0].body_en;
    assert.ok(body.includes(word), `${province}: ${body}`);
    assert.doesNotMatch(body, /Code|Act|Loi|Reg\./, "no statute name is invented");
    assert.deepEqual(out.placeholders, ["employment_law", "licensing_rule"]);
    assert.equal(out.sections.at(-1).body_en, HANDBOOK_FOOTER_EN);
    assert.equal(out.sections.at(-1).body_fr, HANDBOOK_FOOTER_FR);
  }
  const qc = renderHandbookTemplate({
    template: TEMPLATE,
    province: "Québec",
    centreName: "Les Petits",
  });
  assert.equal(qc.language, "fr");
  assert.equal(qc.sections[0].title_fr, "Paie et heures à Les Petits");
  assert.ok(qc.sections[0].body_fr.includes("les règles sur les normes du travail au Québec"));
  const mb = renderHandbookTemplate({
    template: TEMPLATE,
    province: "MB",
    centreName: "Little Oaks",
  });
  assert.equal(mb.language, "en");
  assert.deepEqual(mb.unresolved, ["mystery"]);
  assert.ok(mb.sections[0].body_en.includes("{{mystery}}"));
});

test("every province and territory renders, and Admin wording wins and can be confirmed", () => {
  assert.equal(HANDBOOK_PROVINCES.length, 13);
  for (const province of HANDBOOK_PROVINCES) {
    const out = renderHandbookTemplate({ template: TEMPLATE, province, centreName: "C" });
    assert.doesNotMatch(
      out.sections[0].body_en + out.sections[0].body_fr,
      /\{\{(employment_law|licensing_rule)\}\}/,
    );
  }
  assert.equal(
    renderHandbookTemplate({ template: TEMPLATE, province: "ZZ", centreName: "C" }).province,
    "MB",
  );

  const national = {
    ...TEMPLATE,
    wording: {
      licensing_rule: { en: "the national text", fr: "le texte national", status: "placeholder" },
    },
  };
  const onRow = {
    ...TEMPLATE,
    province: "ON",
    wording: { employment_law: { en: "ADMIN LAW NAME", fr: "NOM ADMIN", status: "confirmed" } },
  };
  const picked = pickHandbookTemplate([national, onRow], "handbook", "on");
  assert.equal(picked, onRow);
  assert.equal(pickHandbookTemplate([national, onRow], "handbook", "MB"), national);
  assert.equal(pickHandbookTemplate([national], "code_of_conduct", "MB"), null);
  const out = renderHandbookTemplate({
    template: picked,
    national,
    province: "ON",
    centreName: "C",
  });
  assert.ok(out.sections[0].body_en.includes("ADMIN LAW NAME"));
  assert.ok(out.sections[0].body_en.includes("the national text"));
  assert.ok(out.sections[0].body_fr.includes("NOM ADMIN"));
  assert.deepEqual(out.placeholders, ["licensing_rule"]);
});

const ownerOnly = { ownsTarget: true, membership: null };
const member = (role, preset, permissions) => ({
  ownsTarget: false,
  membership: { daycareId: "d1", role, preset, permissions },
});

test("role gate for publishing a handbook version", () => {
  const nf = { ok: false, status: 404, error: ACCESS_NOT_FOUND };
  const forbidden = { ok: false, status: 403, error: STAFF_AREA_DENIED };
  const edit = (appRole, actor) => decideHandbookEdit({ flagOn: true, appRole, ...actor });
  const none = { ownsTarget: false, membership: null };
  assert.deepEqual(edit("guest", none), nf);
  assert.deepEqual(edit(null, none), nf);
  assert.deepEqual(edit("parent", none), nf, "unenrolled parent");
  assert.deepEqual(edit("parent", none), nf, "enrolled parent has a booking, not a membership");
  assert.deepEqual(edit("provider", member("staff", "staff", null)), forbidden);
  assert.deepEqual(edit("provider", member("read_only", null, null)), forbidden);
  assert.deepEqual(
    edit("provider", member("staff", "custom", { handbook: "edit" })),
    forbidden,
    "only a manager can hold handbook edit",
  );
  assert.deepEqual(edit("provider", ownerOnly), { ok: true });
  assert.deepEqual(edit("provider", member("owner", null, null)), { ok: true });
  assert.deepEqual(
    edit("provider", member("manager", "manager", null)),
    { ok: true },
    "manager preset edits the same as owners, no custom grant needed",
  );
  assert.deepEqual(
    edit("provider", member("manager", null, null)),
    { ok: true },
    "legacy manager row with no preset falls back to the manager preset",
  );
  assert.deepEqual(
    edit("provider", member("manager", "custom", { ...MANAGER_GRANTS, handbook: "view" })),
    forbidden,
    "an owner can lower one manager to view with a custom grant",
  );
  assert.deepEqual(
    edit("provider", member("manager", "custom", { ...MANAGER_GRANTS, handbook: "none" })),
    forbidden,
    "an owner can lower one manager to none with a custom grant",
  );
  assert.deepEqual(edit("provider", member("staff", "lead", null)), forbidden, "lead preset");
  assert.deepEqual(
    edit("provider", member("manager", "custom", { ...MANAGER_GRANTS, handbook: "edit" })),
    { ok: true },
  );
  assert.deepEqual(edit("provider", none), nf, "a provider from another centre");
  assert.deepEqual(edit("government", none), nf);
  assert.deepEqual(edit("admin", ownerOnly), nf, "Admin never opens a centre handbook");
  assert.deepEqual(edit("support", none), nf);
  assert.deepEqual(edit("support_lead", none), nf);
  assert.deepEqual(
    decideHandbookEdit({ flagOn: false, appRole: "provider", ...ownerOnly }),
    nf,
    "flag off",
  );
});

test("role gate for reading the published handbook", () => {
  const nf = { ok: false, status: 404, error: ACCESS_NOT_FOUND };
  const readAs = (appRole, actor, flagOn = true) =>
    decideHandbookRead({ flagOn, appRole, ...actor });
  assert.deepEqual(
    readAs("provider", member("staff", "staff", null)),
    { ok: true },
    "staff of the same centre",
  );
  assert.deepEqual(readAs("provider", member("read_only", null, null)), { ok: true });
  assert.deepEqual(readAs("provider", member("manager", "manager", null)), { ok: true });
  assert.deepEqual(readAs("provider", ownerOnly), { ok: true });
  assert.deepEqual(
    readAs("provider", { ownsTarget: false, membership: null }),
    nf,
    "staff of another centre",
  );
  for (const role of ["guest", "parent", "government", "admin", "support"]) {
    assert.deepEqual(readAs(role, ownerOnly), nf, role);
  }
  assert.deepEqual(readAs("provider", member("staff", "staff", null), false), nf, "flag off");
});

test("handbook grant: manager preset edits, staff/lead/read-only none, old custom rows keep the same access", () => {
  assert.equal(STAFF_AREAS.length, 9);
  assert.ok(STAFF_AREAS.includes("handbook"));
  assert.equal(STAFF_EDITOR_AREAS.includes("handbook"), false, "editor row hidden while the flag is off");
  assert.equal(staffEditorAreas(false).includes("handbook"), false, "flag off: no handbook row");
  assert.equal(staffEditorAreas(true).includes("handbook"), true, "flag on: handbook row shows");
  assert.deepEqual([...staffEditorAreas(true)], [...STAFF_AREAS]);
  assert.equal(STAFF_GRANTS.handbook, "none");
  assert.equal(LEAD_GRANTS.handbook, "none");
  assert.equal(MANAGER_GRANTS.handbook, "edit");
  assert.equal(presetGrants("manager").handbook, "edit");
  assert.equal(grantsForMember({ role: "read_only", preset: null, permissions: null }).handbook, "none");
  assert.equal(grantsForMember({ role: "manager", preset: null, permissions: null }).handbook, "edit");
  const old = {
    bills: "view",
    messages: "edit",
    children: "none",
    listing: "view",
    calendar: "edit",
    schedule: "edit",
    requests: "edit",
    documents: "view",
  };
  const clean = sanitizeGrants(old);
  for (const [area, level] of Object.entries(old)) assert.equal(clean[area], level);
  assert.equal(clean.handbook, "none");
});

test("retention: archived versions and acknowledgements are kept 7 years", () => {
  assert.equal(HANDBOOK_RETENTION_YEARS, 7);
  assert.equal(
    handbookRetentionUntil("2026-11-28T21:44:00.000Z")?.toISOString(),
    "2033-11-28T21:44:00.000Z",
  );
  assert.equal(
    handbookRetentionUntil(new Date("2026-01-01T00:00:00.000Z"))?.toISOString(),
    "2033-01-01T00:00:00.000Z",
  );
  assert.equal(
    handbookRetentionUntil(Date.UTC(2026, 5, 30, 12))?.toISOString(),
    "2033-06-30T12:00:00.000Z",
  );
  assert.equal(
    handbookRetentionUntil("2024-02-29T10:00:00.000Z")?.toISOString(),
    "2031-03-01T10:00:00.000Z",
    "Feb 29 rolls forward, never shorter than 7 years",
  );
  const start = new Date("2026-11-28T21:44:00.000Z");
  const until = handbookRetentionUntil(start);
  assert.equal(start.toISOString(), "2026-11-28T21:44:00.000Z", "input date is not changed");
  assert.ok(until && until.getTime() - start.getTime() >= 7 * 365 * 24 * 3600 * 1000);
  for (const bad of [null, undefined, "", "not a date"]) assert.equal(handbookRetentionUntil(bad), null);
  const doc = read("src/lib/staff-handbook.ts");
  assert.match(doc, /no purge job in the MVP/);
  assert.match(doc, /Staff read \(and later sign\) the handbook on their own staff page/);
  assert.match(doc, /Not on `desk=employees`/);
});

test("FEATURE_STAFF_HANDBOOK is registered and off by default", () => {
  assert.ok(FEATURE_FLAG_KEYS.includes("FEATURE_STAFF_HANDBOOK"));
  assert.equal(FLAG_DEFAULTS.FEATURE_STAFF_HANDBOOK, false);
  assert.equal(staffHandbookEnabled({}), false);
  assert.equal(staffHandbookEnabled({ FEATURE_STAFF_HANDBOOK: "1" }), true);
  assert.equal(staffHandbookEnabled({ FEATURE_STAFF_HANDBOOK: "0" }), false);
  assert.equal(
    FEATURE_FLAG_CATALOG.find((row) => row.key === "FEATURE_STAFF_HANDBOOK")?.defaultOn,
    false,
  );
  assert.equal(
    productFlagRows().find((row) => row.key === "FEATURE_STAFF_HANDBOOK")?.category,
    "daycare",
  );
  assert.match(read(".env.example"), /^FEATURE_STAFF_HANDBOOK=0$/m);
  assert.match(
    read("docs/flags.md"),
    /`FEATURE_STAFF_HANDBOOK` \| no \| Default \*\*off\*\*\. Off\. No handbook menu, route or server function\. Nothing is sent\./,
  );
});

test("the pure helper has no server or database imports and no US wording", () => {
  const src = read("src/lib/staff-handbook.ts");
  assert.doesNotMatch(src, /from "(\.\/server|@\/lib\/server|kysely|pg|node:)/);
  assert.doesNotMatch(src, /at-will|\bstates?\b|lawyer-reviewed|legal advice/i);
  assert.doesNotMatch(src, /\$\d/);
});
