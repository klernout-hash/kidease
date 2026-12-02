/**
 * India's own tables (migration 0244) and the store that reads them, run for
 * real: every migration is applied to PGlite, then the actual statements in
 * src/lib/server/india-store.ts run against it. PGlite only; no Neon.
 *
 * What this proves:
 *  - a parent can ask for a tour and the centre can reply;
 *  - one parent never sees another parent's request, and one centre never
 *    sees another centre's;
 *  - an India account is refused on Canadian functions, and a Canadian account
 *    on India's;
 *  - nothing India does adds, changes or removes a row in any other table;
 *  - the down file removes India's tables and nothing else.
 *
 * Run: node --experimental-strip-types --no-warnings --test scripts/india-tables.test.mjs
 */
import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { after, before, test } from "node:test";
import { fileURLToPath } from "node:url";
import { PGlite } from "@electric-sql/pglite";
import { parseTourReply, parseTourRequest } from "../src/lib/india/tour-rules.ts";
import {
  PAUSABLE_FLOWS,
  guardMarketRequest,
  marketPause,
  marketPauseKey,
} from "../src/lib/jurisdictions/index.ts";
import {
  cancelTourRequest,
  createTourRequest,
  deleteIndiaAccountData,
  getListedCentre,
  listCentres,
  listMemberCentreIds,
  listTourReplies,
  listTourRequestsForMember,
  listTourRequestsForParent,
  readAccountMarket,
  readMarketPauseRows,
  replyToTourRequest,
  setMarketControl,
  writeAccountMarket,
} from "../src/lib/server/india-store.ts";
import {
  MarketUnavailableError,
  blockOtherMarketOnPrivateHttp,
  enforceAccountMarket,
} from "../src/lib/server/market-guard.server.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const UP = readFileSync(join(root, "migrations/0244_india_pilot_tables.sql"), "utf8");
const DOWN = readFileSync(join(root, "migrations/down/0244_india_pilot_tables.sql"), "utf8");

const INDIA_TABLES = [
  "account_markets",
  "in_centre_members",
  "in_centres",
  "in_tour_replies",
  "in_tour_requests",
  "market_controls",
];
const BOTH = ["CA", "IN"];
const TODAY = "2026-12-02";
const STAGING = { cityId: "bengaluru", today: TODAY, production: false };
const PRODUCTION = { ...STAGING, production: true };

let pg;
let sql;
/** Row count of every table that is not India's, taken before India does anything. */
let canadaBefore;

function toSql(db) {
  const run = async (text, params = []) => (await db.query(text, params)).rows;
  const tagged = async (strings, ...values) => {
    let text = strings[0];
    for (let i = 0; i < values.length; i += 1) text += `$${i + 1}${strings[i + 1]}`;
    return run(text, values);
  };
  tagged.query = run;
  return tagged;
}

async function publicTables() {
  const rows = await sql.query(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE' order by table_name",
  );
  return rows.map((row) => row.table_name);
}

/** Every non-India table and how many rows it holds. */
async function canadaCounts() {
  const out = {};
  for (const table of await publicTables()) {
    if (INDIA_TABLES.includes(table)) continue;
    const rows = await sql.query(`select count(*) as n from "${table}"`);
    out[table] = Number(rows[0].n);
  }
  return out;
}

const VERIFIED = "'2026-11-20T00:00:00Z', 'reviewer-1', 'TODO_OWNER'";

async function seedCentre(id, { city = "bengaluru", status = "active", verified = true, expires = null, synthetic = true } = {}) {
  await sql.query(
    `insert into in_centres
       (id, city_id, name, centre_type, locality, pin_code, status, verified_at, verified_by,
        evidence_source, evidence_expires_on, is_synthetic)
     values ($1, $2, $3, 'daycare', 'Sample Nagar', '560001', $4,
             ${verified ? VERIFIED : "null, null, null"}, $5::date, $6::boolean)`,
    [id, city, `Sample Centre ${id}`, status, expires, synthetic],
  );
}

const request = (centreId, extra = {}) => {
  const parsed = parseTourRequest(
    {
      centreId,
      adultName: "Sample Parent",
      contactPhone: "+91 90000 00001",
      contactEmail: "",
      preferredDate: "2026-12-10",
      preferredSlot: "morning",
      ...extra,
    },
    TODAY,
  );
  assert.equal(parsed.ok, true);
  return parsed.value;
};

const reply = (body) => {
  const parsed = parseTourReply(body, TODAY);
  assert.equal(parsed.ok, true);
  return parsed.value;
};

before(async () => {
  pg = new PGlite({ parsers: { 20: Number, 1082: (v) => v, 1186: (v) => v } });
  await pg.waitReady;
  const names = readdirSync(join(root, "migrations"))
    .filter((name) => name.endsWith(".sql"))
    .sort((a, b) => a.localeCompare(b));
  assert.ok(names.includes("0244_india_pilot_tables.sql"));
  for (const name of names) {
    // Same rule as preview (src/lib/server/pglite-sql.ts): PostGIS is Neon-only.
    if (name.includes("geography") || name.includes("postgis")) continue;
    await pg.exec(readFileSync(join(root, "migrations", name), "utf8"));
  }
  sql = toSql(pg);

  // Two Canadian accounts. They get no row in any India table.
  await pg.exec(`
    insert into "user" (id, name, email, "emailVerified") values
      ('ca-parent', 'Canadian Parent', 'ca-parent@example.com', true),
      ('ca-owner', 'Canadian Owner', 'ca-owner@example.com', true);
    insert into profiles (user_id, role) values ('ca-parent', 'parent'), ('ca-owner', 'provider')
      on conflict (user_id) do nothing;
  `);
  canadaBefore = await canadaCounts();

  // Fake staging centres. A real centre in the same city, for the production view.
  await seedCentre("blr-a");
  await seedCentre("blr-b");
  await seedCentre("blr-real", { synthetic: false });
  await seedCentre("blr-draft", { status: "draft", verified: false });
  await seedCentre("blr-suspended", { status: "suspended" });
  await seedCentre("blr-expired", { expires: "2026-12-01" });
  await seedCentre("blr-expires-today", { expires: TODAY });
  await seedCentre("pune-a", { city: "pune" });
  await sql.query(
    "insert into in_centre_members (centre_id, user_id, role) values ('blr-a', 'in-owner-a', 'owner'), ('blr-b', 'in-owner-b', 'owner')",
  );
  for (const userId of ["in-parent-1", "in-parent-2", "in-owner-a", "in-owner-b"]) {
    const added = await writeAccountMarket(sql, {
      userId,
      account: { market: "IN", cityId: "bengaluru", confirmedBy: "adult" },
    });
    assert.equal(added, true);
  }
});

after(async () => {
  await pg?.close();
});

// ------------------------------------------------------------- the schema

test("0244 applies after every other migration and adds exactly six tables", async () => {
  const tables = await publicTables();
  for (const table of INDIA_TABLES) assert.ok(tables.includes(table), table);
  // Applying it again changes nothing.
  await pg.exec(UP);
  assert.deepEqual(await publicTables(), tables);
});

test("no India table points at a Canadian table, and no Canadian table points at India's", async () => {
  const rows = await sql.query(
    `select c.conrelid::regclass::text as from_table, c.confrelid::regclass::text as to_table
     from pg_constraint c
     where c.contype = 'f'
       and (c.conrelid::regclass::text = any($1::text[]) or c.confrelid::regclass::text = any($1::text[]))`,
    [INDIA_TABLES],
  );
  assert.ok(rows.length >= 4);
  for (const row of rows) {
    assert.ok(INDIA_TABLES.includes(row.from_table), `${row.from_table} -> ${row.to_table}`);
    assert.ok(INDIA_TABLES.includes(row.to_table), `${row.from_table} -> ${row.to_table}`);
  }
});

test("no India column can hold child data, a note or money", async () => {
  const rows = await sql.query(
    `select table_name, column_name, data_type from information_schema.columns
     where table_schema = 'public' and table_name = any($1::text[])`,
    [INDIA_TABLES],
  );
  assert.ok(rows.length >= 40);
  for (const row of rows) {
    assert.doesNotMatch(
      row.column_name,
      /child|kid|birth|dob|^age|photo|image|health|medical|allerg|immun|note|message|comment|body|fee|price|amount|cost|pay|stripe|subscri|subsid|rating|review/,
      `${row.table_name}.${row.column_name}`,
    );
    assert.ok(!/json/.test(row.data_type), `${row.table_name}.${row.column_name}`);
  }
});

test("the database itself refuses a bad row", async () => {
  const refused = async (text, params, why) => {
    await assert.rejects(sql.query(text, params), undefined, why);
  };
  // Active without a verification record.
  await refused(
    "insert into in_centres (id, city_id, name, centre_type, locality, pin_code, status) values ('x1', 'bengaluru', 'X', 'daycare', 'L', '560001', 'active')",
    [],
    "active needs verification",
  );
  await refused(
    "update in_centres set verified_by = null where id = 'blr-a'",
    [],
    "an active centre cannot lose its verification",
  );
  // A Canadian postal code is not a PIN code.
  await refused(
    "insert into in_centres (id, city_id, name, centre_type, locality, pin_code) values ('x2', 'bengaluru', 'X', 'daycare', 'L', 'R3C 0A1')",
    [],
    "pin",
  );
  await refused(
    "insert into in_centres (id, city_id, name, centre_type, locality, pin_code) values ('x3', 'bengaluru', 'X', 'home_daycare', 'L', '560001')",
    [],
    "centre type",
  );
  const tour = (values) =>
    `insert into in_tour_requests (id, centre_id, parent_user_id, city_id, adult_name, contact_phone, contact_email, preferred_date, preferred_slot) values ${values}`;
  await refused(tour("('t1', 'blr-a', 'p', 'bengaluru', 'A', null, null, '2026-12-10', 'morning')"), [], "no contact");
  await refused(tour("('t2', 'blr-a', 'p', 'bengaluru', 'A', '+12045550100', null, '2026-12-10', 'morning')"), [], "phone");
  await refused(tour("('t3', 'blr-a', 'p', 'bengaluru', 'A', null, 'a@b.in', '2026-12-10', '10:30')"), [], "slot");
  await refused(tour("('t4', 'no-such-centre', 'p', 'bengaluru', 'A', null, 'a@b.in', '2026-12-10', 'morning')"), [], "centre");
  await refused(tour(`('t5', 'blr-a', 'p', 'bengaluru', '${"x".repeat(81)}', null, 'a@b.in', '2026-12-10', 'morning')`), [], "name length");
  await refused(
    "insert into account_markets (user_id, market, confirmed_by) values ('u', 'India', 'adult')",
    [],
    "market code",
  );
  await refused(
    "insert into account_markets (user_id, market, confirmed_by) values ('u', 'IN', 'location')",
    [],
    "only an adult or an admin confirms",
  );
  await refused("insert into market_controls (key, value) values ('anything', 'open')", [], "key shape");
  assert.equal(Number((await sql.query("select count(*) as n from in_tour_requests"))[0].n), 0);
});

// ---------------------------------------------------------------- listings

test("the list shows verified, active, unexpired centres in the served city only", async () => {
  const staging = await listCentres(sql, STAGING);
  assert.deepEqual(
    staging.map((c) => c.id),
    ["blr-a", "blr-b", "blr-expires-today", "blr-real"],
  );
  // What the public sees of a centre. No evidence record, no status, no fake-data flag.
  assert.deepEqual(Object.keys(staging[0]).sort(), [
    "addressLine",
    "centreType",
    "id",
    "locality",
    "name",
    "pinCode",
  ]);
  // Production never lists fake staging data.
  assert.deepEqual(
    (await listCentres(sql, PRODUCTION)).map((c) => c.id),
    ["blr-real"],
  );
  // The pilot city is the boundary. Another city has its own (empty or separate) list.
  assert.deepEqual(
    (await listCentres(sql, { ...STAGING, cityId: "pune" })).map((c) => c.id),
    ["pune-a"],
  );
  assert.deepEqual(await listCentres(sql, { ...STAGING, cityId: "winnipeg" }), []);

  for (const centreId of ["blr-draft", "blr-suspended", "blr-expired", "pune-a", "no-such", "ca-daycare"]) {
    assert.equal(await getListedCentre(sql, { ...STAGING, centreId }), null, centreId);
  }
  assert.equal((await getListedCentre(sql, { ...STAGING, centreId: "blr-a" })).id, "blr-a");
  assert.equal(await getListedCentre(sql, { ...PRODUCTION, centreId: "blr-a" }), null);
});

// ---------------------------------------------- request a tour, get a reply

test("a parent asks for a tour, the centre replies, and the parent sees the reply", async () => {
  const created = await createTourRequest(sql, {
    id: "tr-1",
    parentUserId: "in-parent-1",
    context: STAGING,
    request: request("blr-a"),
  });
  assert.deepEqual(created, { created: true, id: "tr-1" });

  // One open request per adult per centre.
  assert.deepEqual(
    await createTourRequest(sql, { id: "tr-dup", parentUserId: "in-parent-1", context: STAGING, request: request("blr-a") }),
    { created: false, reason: "already-open" },
  );
  // A centre that is not on the list cannot be asked.
  for (const centreId of ["blr-draft", "blr-suspended", "blr-expired", "pune-a", "no-such"]) {
    assert.deepEqual(
      await createTourRequest(sql, { id: `tr-${centreId}`, parentUserId: "in-parent-1", context: STAGING, request: request(centreId) }),
      { created: false, reason: "centre-not-listed" },
      centreId,
    );
  }
  // In production a fake centre cannot be asked either.
  assert.deepEqual(
    await createTourRequest(sql, { id: "tr-prod", parentUserId: "in-parent-2", context: PRODUCTION, request: request("blr-a") }),
    { created: false, reason: "centre-not-listed" },
  );

  const mine = await listTourRequestsForParent(sql, "in-parent-1");
  assert.deepEqual(mine, [
    {
      id: "tr-1",
      centreId: "blr-a",
      centreName: "Sample Centre blr-a",
      adultName: "Sample Parent",
      contactPhone: "+919000000001",
      contactEmail: null,
      preferredDate: "2026-12-10",
      preferredSlot: "morning",
      status: "requested",
    },
  ]);
  // A request to a fake centre is itself marked fake.
  assert.deepEqual(await sql.query("select is_synthetic::text as fake from in_tour_requests where id = 'tr-1'"), [
    { fake: "true" },
  ]);

  // The centre sees it and offers another time.
  assert.deepEqual(
    (await listTourRequestsForMember(sql, "in-owner-a")).map((r) => r.id),
    ["tr-1"],
  );
  assert.equal(
    await replyToTourRequest(sql, {
      id: "rp-1",
      requestId: "tr-1",
      responderUserId: "in-owner-a",
      reply: reply({ kind: "propose_time", proposedDate: "2026-12-12", proposedSlot: "evening" }),
    }),
    "new_time_proposed",
  );
  assert.deepEqual(await listTourReplies(sql, { requestId: "tr-1", viewerUserId: "in-parent-1" }), [
    { id: "rp-1", kind: "propose_time", proposedDate: "2026-12-12", proposedSlot: "evening" },
  ]);
  assert.equal((await listTourRequestsForParent(sql, "in-parent-1"))[0].status, "new_time_proposed");

  // Then confirms. After that the request is settled and cannot be answered again.
  assert.equal(
    await replyToTourRequest(sql, { id: "rp-2", requestId: "tr-1", responderUserId: "in-owner-a", reply: reply({ kind: "confirm" }) }),
    "confirmed",
  );
  assert.equal(
    await replyToTourRequest(sql, { id: "rp-3", requestId: "tr-1", responderUserId: "in-owner-a", reply: reply({ kind: "decline" }) }),
    null,
  );
  assert.deepEqual(
    (await listTourReplies(sql, { requestId: "tr-1", viewerUserId: "in-owner-a" })).map((r) => r.kind),
    ["propose_time", "confirm"],
  );
  assert.equal((await listTourRequestsForParent(sql, "in-parent-1"))[0].status, "confirmed");
});

test("inside India: one parent never sees another's request, one centre never sees another's", async () => {
  await createTourRequest(sql, { id: "tr-2", parentUserId: "in-parent-2", context: STAGING, request: request("blr-b", { contactPhone: "", contactEmail: "p2@example.in" }) });

  assert.deepEqual((await listTourRequestsForParent(sql, "in-parent-1")).map((r) => r.id), ["tr-1"]);
  assert.deepEqual((await listTourRequestsForParent(sql, "in-parent-2")).map((r) => r.id), ["tr-2"]);
  assert.deepEqual((await listTourRequestsForMember(sql, "in-owner-a")).map((r) => r.id), ["tr-1"]);
  assert.deepEqual((await listTourRequestsForMember(sql, "in-owner-b")).map((r) => r.id), ["tr-2"]);
  // A parent is not a centre member and a centre owner has sent no request.
  assert.deepEqual(await listTourRequestsForMember(sql, "in-parent-1"), []);
  assert.deepEqual(await listTourRequestsForParent(sql, "in-owner-a"), []);
  assert.deepEqual(await listMemberCentreIds(sql, "in-owner-a"), ["blr-a"]);
  assert.deepEqual(await listMemberCentreIds(sql, "in-parent-1"), []);

  // Replies to someone else's request come back empty, for a parent and for a centre.
  for (const viewerUserId of ["in-parent-2", "in-owner-b", "ca-parent", "nobody"]) {
    assert.deepEqual(await listTourReplies(sql, { requestId: "tr-1", viewerUserId }), [], viewerUserId);
  }

  // Another centre, a parent or a stranger cannot answer, and nothing is written.
  const before = await sql.query("select count(*) as n from in_tour_replies");
  for (const responderUserId of ["in-owner-a", "in-parent-2", "in-parent-1", "ca-owner", "nobody"]) {
    assert.equal(
      await replyToTourRequest(sql, { id: `rp-x-${responderUserId}`, requestId: "tr-2", responderUserId, reply: reply({ kind: "confirm" }) }),
      null,
      responderUserId,
    );
  }
  assert.deepEqual(await sql.query("select count(*) as n from in_tour_replies"), before);
  assert.equal((await listTourRequestsForParent(sql, "in-parent-2"))[0].status, "requested");

  // Only the parent who sent it can withdraw it.
  assert.equal(await cancelTourRequest(sql, { requestId: "tr-2", parentUserId: "in-parent-1" }), false);
  assert.equal(await cancelTourRequest(sql, { requestId: "tr-2", parentUserId: "in-owner-b" }), false);
  assert.equal(await cancelTourRequest(sql, { requestId: "tr-2", parentUserId: "in-parent-2" }), true);
  assert.equal((await listTourRequestsForParent(sql, "in-parent-2"))[0].status, "cancelled");
  assert.equal(await cancelTourRequest(sql, { requestId: "tr-2", parentUserId: "in-parent-2" }), false);
});

// ------------------------------------------------------ the two markets

test("a Canadian account has no market on file; an India account is refused on Canadian functions", async () => {
  assert.equal(await readAccountMarket(sql, "ca-parent"), null);
  assert.equal(await readAccountMarket(sql, "nobody"), null);
  assert.deepEqual(await readAccountMarket(sql, "in-parent-1"), {
    market: "IN",
    cityId: "bengaluru",
    confirmedBy: "adult",
  });

  // The real guard, fed by the real table.
  const deps = { available: () => BOTH, storedMarket: (userId) => readAccountMarket(sql, userId) };
  await assert.doesNotReject(enforceAccountMarket("ca-parent", deps));
  await assert.doesNotReject(enforceAccountMarket("ca-owner", deps));
  for (const userId of ["in-parent-1", "in-owner-a"]) {
    await assert.rejects(enforceAccountMarket(userId, deps), (err) => {
      assert.ok(err instanceof MarketUnavailableError);
      assert.equal(err.reason, "wrong-market");
      assert.equal(err.status, 403);
      return true;
    });
    const blocked = await blockOtherMarketOnPrivateHttp({ ...deps, sessionUser: async () => ({ id: userId }) });
    assert.equal(blocked.status, 403);
  }
  assert.equal(
    await blockOtherMarketOnPrivateHttp({ ...deps, sessionUser: async () => ({ id: "ca-parent" }) }),
    null,
  );

  // And the other way round, on India's surface.
  const onIndia = async (userId, capability) =>
    guardMarketRequest({
      available: BOTH,
      surface: "IN",
      account: { stored: await readAccountMarket(sql, userId) },
      capability,
      cityId: "bengaluru",
      pause: marketPause("IN", [{ key: marketPauseKey("IN", "tourRequests"), value: "open" }]),
    });
  for (const capability of ["browseListings", "tourRequests", "providerTourReply"]) {
    assert.equal((await onIndia("ca-parent", capability)).reason, "wrong-market", capability);
    assert.equal((await onIndia("in-parent-1", capability)).ok, true, capability);
  }
  // India off: the table is never read, whatever it holds.
  let reads = 0;
  await enforceAccountMarket("in-parent-1", {
    available: () => ["CA"],
    storedMarket: async () => {
      reads++;
      return readAccountMarket(sql, "in-parent-1");
    },
  });
  assert.equal(reads, 0);
});

test("an account's market is written once and does not move", async () => {
  for (const account of [
    { market: "CA", cityId: null, confirmedBy: "adult" },
    { market: "IN", cityId: "pune", confirmedBy: "admin" },
  ]) {
    assert.equal(await writeAccountMarket(sql, { userId: "in-parent-1", account }), false);
  }
  assert.deepEqual(await readAccountMarket(sql, "in-parent-1"), {
    market: "IN",
    cityId: "bengaluru",
    confirmedBy: "adult",
  });
  // A market that is not a known country is never stored.
  for (const market of ["US", "india", "", null]) {
    assert.equal(
      await writeAccountMarket(sql, { userId: "someone-new", account: { market, cityId: null, confirmedBy: "adult" } }),
      false,
    );
  }
  assert.equal(await readAccountMarket(sql, "someone-new"), null);
});

test("pause: every new India flow is paused until its row says open, and Canada is never paused", async () => {
  assert.deepEqual(await readMarketPauseRows(sql, "IN"), []);
  assert.deepEqual(marketPause("IN", await readMarketPauseRows(sql, "IN")), { signUp: true, tourRequests: true });

  await setMarketControl(sql, { key: marketPauseKey("IN", "tourRequests"), value: "open", updatedBy: "staging-panel" });
  assert.deepEqual(marketPause("IN", await readMarketPauseRows(sql, "IN")), { signUp: true, tourRequests: false });

  const ask = async () =>
    guardMarketRequest({
      available: BOTH,
      surface: "IN",
      account: { stored: await readAccountMarket(sql, "in-parent-1") },
      capability: "tourRequests",
      cityId: "bengaluru",
      pause: marketPause("IN", await readMarketPauseRows(sql, "IN")),
    });
  assert.equal((await ask()).ok, true);

  // The pause drill: one row, no deploy.
  await setMarketControl(sql, { key: marketPauseKey("IN", "tourRequests"), value: "paused", updatedBy: "staging-panel" });
  const paused = await ask();
  assert.equal(paused.ok, false);
  assert.equal(paused.reason, "paused");
  assert.equal(paused.status, 503);
  assert.deepEqual(
    (await readMarketPauseRows(sql, "IN")).map((row) => row.key),
    [marketPauseKey("IN", "tourRequests")],
  );
  // Only pause rows are read back, and only this market's.
  await setMarketControl(sql, { key: "market_pause:CA:tourRequests", value: "paused", updatedBy: "test" });
  assert.equal((await readMarketPauseRows(sql, "IN")).length, 1);
  assert.deepEqual(marketPause("CA", await readMarketPauseRows(sql, "CA")), { signUp: false, tourRequests: false });
  assert.deepEqual([...PAUSABLE_FLOWS], ["signUp", "tourRequests"]);
});

test("nothing India did added, changed or removed a row in any other table", async () => {
  assert.deepEqual(await canadaCounts(), canadaBefore);
  // India centres are not Canadian listings and Canadian tours are not India's.
  assert.equal(Number((await sql.query("select count(*) as n from daycares where id like 'blr-%' or id like 'pune-%'"))[0].n), 0);
  assert.equal(Number((await sql.query("select count(*) as n from tour_requests"))[0].n), canadaBefore.tour_requests);
  assert.equal(Number((await sql.query("select count(*) as n from in_tour_requests"))[0].n), 2);
});

// ------------------------------------------------------------- deletion

test("deleting an account's India data removes its requests, memberships and market, and nobody else's", async () => {
  const removed = await deleteIndiaAccountData(sql, "in-parent-1");
  assert.equal(removed, 2);
  assert.deepEqual(await listTourRequestsForParent(sql, "in-parent-1"), []);
  assert.equal(await readAccountMarket(sql, "in-parent-1"), null);
  // The replies to that request went with it.
  assert.equal(Number((await sql.query("select count(*) as n from in_tour_replies where request_id = 'tr-1'"))[0].n), 0);
  // The centre no longer sees it. The other parent and both centres are untouched.
  assert.deepEqual(await listTourRequestsForMember(sql, "in-owner-a"), []);
  assert.deepEqual((await listTourRequestsForParent(sql, "in-parent-2")).map((r) => r.id), ["tr-2"]);
  assert.deepEqual(await listMemberCentreIds(sql, "in-owner-a"), ["blr-a"]);
  assert.notEqual(await readAccountMarket(sql, "in-parent-2"), null);

  assert.equal(await deleteIndiaAccountData(sql, "in-owner-b"), 2);
  assert.deepEqual(await listMemberCentreIds(sql, "in-owner-b"), []);
  // A Canadian account holds nothing here.
  assert.equal(await deleteIndiaAccountData(sql, "ca-parent"), 0);
  assert.deepEqual(await canadaCounts(), canadaBefore);
});

// ----------------------------------------------------------- the way back

test("the down file removes India's six tables and leaves every other table and row as it was", async () => {
  const withIndia = await publicTables();
  await pg.exec(DOWN);
  const without = await publicTables();
  assert.deepEqual(
    without,
    withIndia.filter((table) => !INDIA_TABLES.includes(table)),
  );
  assert.deepEqual(await canadaCounts(), canadaBefore);
  // Safe to run twice, and the up file applies again afterwards.
  await pg.exec(DOWN);
  await pg.exec(UP);
  assert.deepEqual(await publicTables(), withIndia);
  assert.deepEqual(await listCentres(sql, STAGING), []);
});
