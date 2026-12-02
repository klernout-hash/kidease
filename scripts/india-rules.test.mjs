import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import {
  ANSWERABLE_STATUSES,
  CENTRE_TYPES,
  TOUR_MAX_DAYS_AHEAD,
  TOUR_REPLY_FIELDS,
  TOUR_REPLY_KINDS,
  TOUR_REQUEST_FIELDS,
  TOUR_REQUEST_STATUSES,
  TOUR_SLOTS,
  centreListing,
  indiaPhone,
  indiaPinCode,
  indiaToday,
  isoDate,
  parseTourReply,
  parseTourRequest,
  statusAfterReply,
  tourDateAllowed,
} from "../src/lib/india/tour-rules.ts";
import { INDIA } from "../src/lib/jurisdictions/index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const UP = "migrations/0244_india_pilot_tables.sql";
const DOWN = "migrations/down/0244_india_pilot_tables.sql";
const INDIA_TABLES = [
  "account_markets",
  "in_centre_members",
  "in_centres",
  "in_tour_replies",
  "in_tour_requests",
  "market_controls",
];

const TODAY = "2026-12-02";
const GOOD = {
  centreId: "in-blr-001",
  adultName: "Asha Rao",
  contactPhone: "+91 98765 43210",
  contactEmail: "",
  preferredDate: "2026-12-10",
  preferredSlot: "morning",
};

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

/** SQL with comments removed, lower case. */
function sqlBody(text) {
  return text
    .split("\n")
    .map((line) => line.replace(/--.*$/, ""))
    .join("\n")
    .toLowerCase();
}

// ------------------------------------------------------------ tour request

test("a tour request holds the adult's contact details, the centre, a date and a time of day", () => {
  assert.deepEqual([...TOUR_REQUEST_FIELDS], [
    "centreId",
    "adultName",
    "contactPhone",
    "contactEmail",
    "preferredDate",
    "preferredSlot",
  ]);
  const parsed = parseTourRequest(GOOD, TODAY);
  assert.deepEqual(parsed, {
    ok: true,
    value: {
      centreId: "in-blr-001",
      adultName: "Asha Rao",
      contactPhone: "+919876543210",
      contactEmail: null,
      preferredDate: "2026-12-10",
      preferredSlot: "morning",
    },
  });
  // Email alone is enough, and so is a Kannada name.
  const email = parseTourRequest(
    { ...GOOD, adultName: " ಆಶಾ  ರಾವ್ ", contactPhone: null, contactEmail: " Asha@Example.IN " },
    TODAY,
  );
  assert.equal(email.ok, true);
  assert.equal(email.value.adultName, "ಆಶಾ ರಾವ್");
  assert.equal(email.value.contactEmail, "asha@example.in");
  assert.equal(email.value.contactPhone, null);
});

test("a field the pilot does not collect is refused, not dropped: no child data and no note", () => {
  for (const extra of [
    "childName",
    "childAge",
    "childBirthDate",
    "dob",
    "children",
    "note",
    "message",
    "medical",
    "allergies",
    "photo",
    "market",
    "cityId",
    "status",
    "isSynthetic",
  ]) {
    const parsed = parseTourRequest({ ...GOOD, [extra]: "x" }, TODAY);
    assert.equal(parsed.ok, false, extra);
    assert.ok(parsed.errors.includes("unknown-field"), extra);
  }
  // The name field cannot carry a birth date, an age or a phone number, in any script.
  for (const adultName of [
    "Asha Rao 12/03/2023",
    "Asha (son age 3)",
    "ಆಶಾ ೩",
    "Asha 9876543210",
    "asha@example.in",
    "Asha\nson Arjun",
    "<b>Asha</b>",
    "",
    "   ",
    "x".repeat(81),
    42,
    null,
  ]) {
    const parsed = parseTourRequest({ ...GOOD, adultName }, TODAY);
    assert.equal(parsed.ok, false, String(adultName));
    assert.ok(parsed.errors.includes("adultName"), String(adultName));
  }
  for (const bad of [null, undefined, "", 7, [], [GOOD]]) {
    assert.deepEqual(parseTourRequest(bad, TODAY), { ok: false, errors: ["not-an-object"] });
  }
});

test("contact: an Indian phone number or an email, at least one", () => {
  for (const [raw, want] of [
    ["9876543210", "+919876543210"],
    ["09876543210", "+919876543210"],
    ["919876543210", "+919876543210"],
    ["+91-98765-43210", "+919876543210"],
    ["+91 (98765) 43210", "+919876543210"],
  ]) {
    assert.equal(indiaPhone(raw), want, raw);
  }
  for (const raw of ["", "12345", "+1 204 555 0100", "+44 20 7946 0958", "98765432101", "call me", 9876543210, null]) {
    assert.equal(indiaPhone(raw), null, String(raw));
  }
  assert.equal(INDIA.callingCode, "+91");

  const none = parseTourRequest({ ...GOOD, contactPhone: "", contactEmail: null }, TODAY);
  assert.equal(none.ok, false);
  assert.deepEqual(none.errors, ["contact"]);
  const badPhone = parseTourRequest({ ...GOOD, contactPhone: "+1 204 555 0100" }, TODAY);
  assert.deepEqual(badPhone.errors, ["contactPhone"]);
  const badEmail = parseTourRequest({ ...GOOD, contactEmail: "not an email" }, TODAY);
  assert.deepEqual(badEmail.errors, ["contactEmail"]);

  assert.equal(indiaPinCode("560001"), "560001");
  assert.equal(indiaPinCode("560 001"), "560001");
  for (const raw of ["56001", "5600011", "R3C 0A1", "", null, 560001]) {
    assert.equal(indiaPinCode(raw), null, String(raw));
  }
});

test("a tour date is a real date after today in India and at most 60 days ahead", () => {
  assert.equal(TOUR_MAX_DAYS_AHEAD, 60);
  assert.equal(tourDateAllowed("2026-12-03", TODAY), true);
  assert.equal(tourDateAllowed("2027-01-31", TODAY), true);
  for (const bad of [TODAY, "2026-12-01", "2027-02-01", "2026-02-30", "2026-13-01", "10/12/2026", "", null, 20261210]) {
    assert.equal(tourDateAllowed(bad, TODAY), false, String(bad));
    assert.equal(parseTourRequest({ ...GOOD, preferredDate: bad }, TODAY).ok, false, String(bad));
  }
  assert.equal(isoDate("2028-02-29"), "2028-02-29");
  assert.equal(isoDate("2027-02-29"), null);

  assert.deepEqual([...TOUR_SLOTS], ["morning", "afternoon", "evening"]);
  for (const slot of ["", "10:30", "night", "Morning", null]) {
    const parsed = parseTourRequest({ ...GOOD, preferredSlot: slot }, TODAY);
    assert.deepEqual(parsed.errors, ["preferredSlot"], String(slot));
  }

  // India has one time zone and no clock change. Midnight there is 18:30 UTC.
  assert.equal(INDIA.timeZone, "Asia/Kolkata");
  assert.equal(indiaToday(new Date("2026-12-02T18:29:59Z")), "2026-12-02");
  assert.equal(indiaToday(new Date("2026-12-02T18:30:00Z")), "2026-12-03");
  assert.equal(indiaToday(new Date("2026-06-30T23:00:00Z")), "2026-07-01");
});

// ------------------------------------------------------------------ reply

test("a centre's reply is confirm, decline, or another date and time of day. No message text", () => {
  assert.deepEqual([...TOUR_REPLY_FIELDS], ["kind", "proposedDate", "proposedSlot"]);
  assert.deepEqual([...TOUR_REPLY_KINDS], ["confirm", "decline", "propose_time"]);

  assert.deepEqual(parseTourReply({ kind: "confirm" }, TODAY), {
    ok: true,
    value: { kind: "confirm", proposedDate: null, proposedSlot: null },
  });
  assert.deepEqual(parseTourReply({ kind: "decline", proposedDate: "", proposedSlot: null }, TODAY), {
    ok: true,
    value: { kind: "decline", proposedDate: null, proposedSlot: null },
  });
  assert.deepEqual(
    parseTourReply({ kind: "propose_time", proposedDate: "2026-12-12", proposedSlot: "evening" }, TODAY),
    { ok: true, value: { kind: "propose_time", proposedDate: "2026-12-12", proposedSlot: "evening" } },
  );

  for (const extra of ["message", "note", "text", "centreNote", "status", "childName"]) {
    const parsed = parseTourReply({ kind: "confirm", [extra]: "x" }, TODAY);
    assert.equal(parsed.ok, false, extra);
    assert.ok(parsed.errors.includes("unknown-field"), extra);
  }
  assert.deepEqual(parseTourReply({ kind: "maybe" }, TODAY).errors, ["kind"]);
  assert.deepEqual(parseTourReply({}, TODAY).errors, ["kind"]);
  assert.deepEqual(parseTourReply({ kind: "propose_time" }, TODAY).errors, ["proposedDate", "proposedSlot"]);
  assert.deepEqual(
    parseTourReply({ kind: "propose_time", proposedDate: TODAY, proposedSlot: "morning" }, TODAY).errors,
    ["proposedDate"],
  );
  // A confirm cannot smuggle a new time in.
  assert.deepEqual(
    parseTourReply({ kind: "confirm", proposedDate: "2026-12-12", proposedSlot: "morning" }, TODAY).errors,
    ["proposedDate", "proposedSlot"],
  );

  assert.equal(statusAfterReply("confirm"), "confirmed");
  assert.equal(statusAfterReply("decline"), "declined");
  assert.equal(statusAfterReply("propose_time"), "new_time_proposed");
  assert.deepEqual([...ANSWERABLE_STATUSES], ["requested", "new_time_proposed"]);
  for (const status of ANSWERABLE_STATUSES) assert.ok(TOUR_REQUEST_STATUSES.includes(status));
});

// ---------------------------------------------------------------- listing

test("a centre is listed only when active, verified, unexpired, in the served city, and real in production", () => {
  const verified = {
    cityId: "bengaluru",
    status: "active",
    verifiedAt: "2026-11-20T00:00:00Z",
    verifiedBy: "reviewer-1",
    evidenceSource: "TODO_OWNER",
    evidenceExpiresOn: null,
    isSynthetic: false,
  };
  const context = { cityId: "bengaluru", today: TODAY, production: true };
  assert.deepEqual(centreListing(verified, context), { listed: true });
  assert.deepEqual(centreListing({ ...verified, evidenceExpiresOn: TODAY }, context), { listed: true });

  const refused = [
    [{ cityId: "pune" }, "other-city"],
    [{ status: "draft" }, "not-active"],
    [{ status: "suspended" }, "not-active"],
    [{ verifiedAt: null }, "not-verified"],
    [{ verifiedBy: null }, "not-verified"],
    [{ evidenceSource: null }, "not-verified"],
    [{ evidenceSource: "" }, "not-verified"],
    [{ evidenceExpiresOn: "2026-12-01" }, "evidence-expired"],
    [{ isSynthetic: true }, "synthetic-in-production"],
  ];
  for (const [change, reason] of refused) {
    assert.deepEqual(centreListing({ ...verified, ...change }, context), { listed: false, reason });
  }
  // Fake centres show in staging only.
  assert.deepEqual(centreListing({ ...verified, isSynthetic: true }, { ...context, production: false }), {
    listed: true,
  });
  assert.deepEqual([...CENTRE_TYPES], ["daycare", "preschool"]);
});

// -------------------------------------------------------------- migration

test("migration 0244 is additive: six new tables and nothing else", () => {
  const up = sqlBody(read(UP));
  const created = [...up.matchAll(/create table if not exists ([a-z_]+)/g)].map((m) => m[1]).sort();
  assert.deepEqual(created, INDIA_TABLES);
  // Every statement is a create. Nothing existing is altered, dropped, filled or read.
  const statements = up
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const statement of statements) {
    assert.match(statement, /^create (table|index) if not exists /, statement.slice(0, 60));
  }
  for (const banned of [
    /\balter\b/,
    /\bdrop\b/,
    /\btruncate\b/,
    /\binsert\b/,
    /\bupdate\b/,
    /\bdelete from\b/,
    /\bgrant\b/,
    /\bdo \$\$/,
  ]) {
    assert.doesNotMatch(up, banned, String(banned));
  }
  // Foreign keys point only at India's own tables. No Canadian table is named.
  const referenced = [...up.matchAll(/references ([a-z_"]+)/g)].map((m) => m[1]);
  assert.ok(referenced.length > 0);
  for (const table of referenced) assert.ok(INDIA_TABLES.includes(table), table);
  for (const canadian of ['"user"', "daycares", "profiles", "bookings", "conversations", "children", "provider_daycares"]) {
    assert.equal(up.includes(canadian), false, canadian);
  }
  assert.doesNotMatch(up, /\btour_requests\b(?<!in_tour_requests)/);
  // Indexes sit on the new tables only.
  for (const m of up.matchAll(/create index if not exists [a-z_]+\s+on ([a-z_]+)/g)) {
    assert.ok(INDIA_TABLES.includes(m[1]), m[1]);
  }
  // The number is not shared with another migration.
  const names = readdirSync(join(root, "migrations")).filter((name) => name.endsWith(".sql"));
  assert.deepEqual(
    names.filter((name) => name.startsWith("0244_")),
    ["0244_india_pilot_tables.sql"],
  );
  assert.match(read(UP), /Apply by hand \(Neon SQL\) BEFORE the code that reads these tables/);
  assert.match(read(UP), /Undo: migrations\/down\/0244_india_pilot_tables\.sql/);
});

test("migration 0244 has no column for child data, free text from a family, or money", () => {
  const up = sqlBody(read(UP));
  const columns = [];
  for (const block of up.matchAll(/create table if not exists [a-z_]+ \(([\s\S]*?)\n\)/g)) {
    for (const line of block[1].split("\n")) {
      const m = line.match(/^\s+([a-z_]+) (text|date|boolean|timestamptz|int|integer|numeric|jsonb)\b/);
      if (m) columns.push(m[1]);
    }
  }
  assert.ok(columns.length >= 40, `parsed ${columns.length} columns`);
  for (const column of columns) {
    assert.doesNotMatch(
      column,
      /child|kid|birth|dob|\bage|photo|image|health|medical|allerg|immun|note|message|comment|body|fee|price|amount|cost|pay|stripe|subscri|subsid|rating|review/,
      column,
    );
  }
  // No JSON blob that could hold anything.
  assert.doesNotMatch(up, /\bjsonb?\b/);
  // The only free text a family types is the adult's own name, and it is capped.
  assert.match(up, /char_length\(adult_name\) between 1 and 80/);
  // The database repeats the rules, so a bug in the app cannot store a bad row.
  assert.match(up, /status <> 'active'\s+or \(verified_at is not null and verified_by is not null and evidence_source is not null\)/);
  assert.match(up, /contact_phone is not null or contact_email is not null/);
  assert.match(up, /kind in \('confirm', 'decline', 'propose_time'\)/);
  assert.match(up, /preferred_slot in \('morning', 'afternoon', 'evening'\)/);
  assert.match(up, /pin_code ~ '\^\[0-9\]\{6\}\$'/);
});

test("the down file drops exactly what 0244 created and touches nothing else", () => {
  assert.ok(existsSync(join(root, DOWN)));
  const down = sqlBody(read(DOWN));
  const dropped = [...down.matchAll(/drop table if exists ([a-z_]+)/g)].map((m) => m[1]).sort();
  assert.deepEqual(dropped, INDIA_TABLES);
  const statements = down
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean);
  for (const statement of statements) {
    assert.match(statement, /^drop (table|index) if exists [a-z_]+$/, statement);
  }
  const upIndexes = [...sqlBody(read(UP)).matchAll(/create index if not exists ([a-z_]+)/g)].map((m) => m[1]).sort();
  const downIndexes = [...down.matchAll(/drop index if exists ([a-z_]+)/g)].map((m) => m[1]).sort();
  assert.deepEqual(downIndexes, upIndexes);
  assert.doesNotMatch(down, /cascade/);
  // Children before parents, so no drop needs CASCADE.
  const order = [...down.matchAll(/drop table if exists ([a-z_]+)/g)].map((m) => m[1]);
  assert.ok(order.indexOf("in_tour_replies") < order.indexOf("in_tour_requests"));
  assert.ok(order.indexOf("in_tour_requests") < order.indexOf("in_centres"));
  assert.ok(order.indexOf("in_centre_members") < order.indexOf("in_centres"));
});

// ------------------------------------------------------------ source pins

test("only the India store names India's tables, and it names no Canadian table", () => {
  const namesIndiaTable = /\b(in_centres|in_centre_members|in_tour_requests|in_tour_replies|account_markets|market_controls)\b/;
  const users = walk(join(root, "src"))
    .filter((file) => /\.(ts|tsx)$/.test(file) && namesIndiaTable.test(readFileSync(file, "utf8")))
    .map((file) => relative(root, file).replaceAll("\\", "/"))
    .sort();
  assert.deepEqual(users, ["src/lib/server/india-store.ts"]);

  const store = read("src/lib/server/india-store.ts");
  // Every table a statement reads or writes is one of the six.
  const code = store
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/^\s*\/\/.*$/gm, "")
    .replace(/^import [\s\S]*?;$/gm, "");
  const tables = new Set();
  for (const m of code.matchAll(/\b(?:from|join|into|update)\s+([a-z_"]+)/g)) tables.add(m[1]);
  // CTE names are not tables, and "do update set" names no table.
  for (const word of ["allowed", "reply", "gone_requests", "gone_members", "gone_market", "set"]) {
    tables.delete(word);
  }
  assert.deepEqual([...tables].sort(), INDIA_TABLES);
  for (const canadian of ['"user"', "daycares", "profiles", "bookings", "conversations", "children"]) {
    assert.equal(code.includes(canadian), false, canadian);
  }
  // Values are always parameters. No statement is built from a caller's string.
  assert.doesNotMatch(code, /\$\{(?!PUBLIC_CENTRE_COLUMNS|LISTED_CENTRE_SQL|TOUR_REQUEST_COLUMNS)[^}]+\}/);
});

test("every private read carries the caller's own user id", () => {
  const store = read("src/lib/server/india-store.ts");
  const body = (name) => {
    const at = store.indexOf(`export async function ${name}(`);
    assert.ok(at > 0, name);
    const next = store.indexOf("\nexport ", at + 1);
    return store.slice(at, next < 0 ? undefined : next);
  };
  assert.match(body("listTourRequestsForParent"), /where r\.parent_user_id = \$1/);
  assert.match(body("listTourRequestsForMember"), /join in_centre_members m on m\.centre_id = r\.centre_id and m\.user_id = \$1/);
  assert.match(body("listTourReplies"), /r\.parent_user_id = \$2/);
  assert.match(body("listTourReplies"), /m\.centre_id = r\.centre_id and m\.user_id = \$2/);
  assert.match(body("replyToTourRequest"), /join in_centre_members m on m\.centre_id = r\.centre_id and m\.user_id = \$2/);
  assert.match(body("cancelTourRequest"), /where id = \$1 and parent_user_id = \$2/);
  // There is no way to fetch a request by id alone.
  assert.doesNotMatch(store, /export async function (getTourRequest|readTourRequest|tourRequestById)\b/);
  // The public list never returns the evidence record or the fake-data flag.
  const columns = store.slice(store.indexOf("const PUBLIC_CENTRE_COLUMNS"), store.indexOf("const LISTED_CENTRE_SQL"));
  assert.doesNotMatch(columns, /verified|evidence|synthetic|status/);
  // Both public reads and the insert use the one listing rule.
  for (const name of ["listCentres", "getListedCentre", "createTourRequest"]) {
    assert.match(body(name), /\$\{LISTED_CENTRE_SQL\}/, name);
  }
});
