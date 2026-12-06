import assert from "node:assert/strict";
import { existsSync } from "node:fs";
import { registerHooks } from "node:module";
import { dirname, join } from "node:path";
import { after, before, beforeEach, test } from "node:test";
import { fileURLToPath, pathToFileURL } from "node:url";

// Saved-search demand must stay inside the officer's province or territory.
// These tests fail while a shared postal first letter (X is both NT and NU)
// lets one territorial desk read the other territory's saved searches.
// They pass once each returned row belongs to the officer's territory.
//
// The database is the embedded Postgres the app already ships (PGLite).
// Session lookup and the second-factor cookie are the only stand-ins:
// there is no HTTP request in this process. Territory checks, the demand
// query, k-anonymity, and the CSV export are the real handlers.

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const key = "__kideaseGovDemandPostalTest";
const prefix = "kidease-gov-demand-postal:";

const modules = {
  transport: `
    export const createServerOnlyFn = (fn) => fn;
    export const createClientOnlyFn = (fn) => fn;
    export function createMiddleware() {
      return { client() { return this; }, server(run) { return { run }; } };
    }
    export function createServerFn() {
      let guards = [], validate = value => value;
      return {
        middleware(value) { guards = value; return this; },
        validator(value) { validate = value; return this; },
        handler(run) {
          return async (input = {}) => {
            const data = validate(input.data);
            const next = (index, context) => index === guards.length
              ? run({ data, context })
              : guards[index].run({
                  context,
                  next: value => next(index + 1, { ...context, ...value?.context }),
                });
            return next(0, {});
          };
        },
      };
    }`,
  db: `export async function getSql() {
    const sql = globalThis.${key}.sql;
    if (!sql) throw new Error("Test database is not open");
    return sql;
  }`,
  verify: `export async function requireUserId() {
    const state = globalThis.${key};
    if (!state.userId) throw Object.assign(new Error("Not authenticated"), { status: 401 });
    return state.userId;
  }`,
  isolation: `export function assertSameSiteRequest() {
    const state = globalThis.${key};
    if (!state.request) return;
    if (state.sameSite(state.request) === "allow") return;
    throw Object.assign(new Error("Forbidden: cross-site request blocked"), { status: 403 });
  }`,
  twoFactor: `export function isCurrentUserTwoFactorVerified() {
    return globalThis.${key}.twoFactor === true;
  }`,
};

const replacements = new Map(
  [
    ["src/lib/db.ts", "db"],
    ["src/lib/auth/verify.server.ts", "verify"],
    ["src/lib/auth/isolation.server.ts", "isolation"],
    ["src/lib/server/two-factor.server.ts", "twoFactor"],
  ].map(([file, name]) => [pathToFileURL(join(root, file)).href, name]),
);

function sourceFile(specifier, parentURL) {
  let file;
  if (specifier.startsWith("@/")) file = join(root, "src", specifier.slice(2));
  else if (specifier.startsWith(".") && parentURL?.startsWith("file:")) file = fileURLToPath(new URL(specifier, parentURL));
  if (!file) return null;
  return [file, `${file}.ts`, `${file}.tsx`, `${file}.mjs`].find(existsSync) ?? null;
}

const hooks = registerHooks({
  resolve(specifier, context, nextResolve) {
    if (specifier === "@tanstack/react-start") return { url: `${prefix}transport`, shortCircuit: true };
    const file = sourceFile(specifier, context.parentURL);
    if (!file) return nextResolve(specifier, context);
    const url = pathToFileURL(file).href;
    const mock = replacements.get(url);
    return { url: mock ? `${prefix}${mock}` : url, shortCircuit: true };
  },
  load(url, context, nextLoad) {
    if (!url.startsWith(prefix)) return nextLoad(url, context);
    return { format: "module", source: modules[url.slice(prefix.length)], shortCircuit: true };
  },
});

const { PGlite } = await import("@electric-sql/pglite");
const { evaluateSameSiteRequest } = await import("../src/lib/access-control.ts");
const { provinceFromPostalCode } = await import("../src/lib/geo.ts");
const { loadGovDeskPage, exportGovDeskCsv } = await import("../src/lib/server/gov-desk.ts");
const { joinAreaWaitlist } = await import("../src/lib/server/area-waitlist.ts");

const SCHEMA = `
  create table profiles (
    user_id text primary key,
    role text not null default 'parent',
    locale text not null default 'en',
    phone text,
    city text,
    gov_province text,
    created_at timestamptz not null default now(),
    check (role in ('parent', 'provider', 'admin', 'support', 'support_lead', 'government'))
  );
  create table government_orgs (
    id text primary key,
    name text not null,
    province text not null,
    demo int not null default 0,
    created_at timestamptz not null default now()
  );
  create table government_members (
    user_id text primary key,
    org_id text not null references government_orgs(id),
    status text not null default 'active',
    read_only int not null default 1,
    created_at timestamptz not null default now(),
    revoked_at timestamptz,
    check (status in ('active', 'revoked'))
  );
  create table government_audit (
    id text primary key,
    user_id text,
    action text not null,
    province text,
    created_at timestamptz not null default now()
  );
  create table saved_searches (
    id text primary key,
    user_id text not null,
    name text not null,
    center_lat double precision not null,
    center_lng double precision not null,
    center_label text not null,
    radius_km int not null,
    age_band text not null default 'any',
    filters jsonb not null default '{}',
    alerts_enabled int not null default 1,
    last_checked_at timestamptz,
    created_at timestamptz not null default now(),
    updated_at timestamptz not null default now(),
    kind text not null default 'search',
    start_date date,
    postal_code text,
    check (age_band in ('any', 'infant', 'toddler', 'preschool')),
    check (radius_km >= 1 and radius_km <= 50),
    check (kind in ('search', 'waitlist_area'))
  );
  create table search_alert_notices (
    id text primary key,
    user_id text not null,
    saved_search_id text,
    daycare_id text,
    kind text not null,
    title text not null,
    body text,
    read_at timestamptz,
    created_at timestamptz not null default now(),
    check (kind in ('new_centre', 'vacancy_reconfirmed', 'waitlist_pulse', 'request_reply', 'area_waitlist'))
  );
  create table provider_daycares (
    user_id text not null,
    daycare_id text not null,
    primary key (user_id, daycare_id)
  );
  create table centre_members (
    user_id text not null,
    daycare_id text not null,
    status text not null,
    primary key (user_id, daycare_id)
  );
  create table outbound_controls (
    key text primary key,
    value text not null,
    updated_at timestamptz not null default now(),
    updated_by text
  );
`;

const OFFICERS = [
  ["officer-nt", "org-nt", "Northwest Territories desk", "NT"],
  ["officer-nu", "org-nu", "Nunavut desk", "NU"],
  ["officer-on", "org-on", "Ontario desk", "ON"],
  ["officer-mb", "org-mb", "Manitoba desk", "MB"],
];

function state() {
  return globalThis[key];
}

function demandQueries() {
  return state().queries.filter((text) => /from\s+saved_searches/i.test(text) && /age_band/i.test(text));
}

before(async () => {
  const pg = new PGlite({
    parsers: {
      20: Number,
      1082: (value) => value,
      1186: (value) => value,
    },
  });
  await pg.waitReady;
  await pg.exec(SCHEMA);
  const run = async (text, params = []) => {
    state().queries.push(text);
    try {
      const result = await pg.query(text, params);
      return result.rows;
    } catch (error) {
      state().sqlErrors.push({ text: text.slice(0, 240), message: error instanceof Error ? error.message : String(error) });
      throw error;
    }
  };
  const sql = (parts, ...values) => run(parts.reduce((text, part, index) => text + (index ? `$${index}` : "") + part, ""), values);
  sql.query = (text, params = []) => run(text, params);
  globalThis[key] = {
    sql,
    pg,
    userId: "",
    twoFactor: false,
    request: null,
    sameSite: evaluateSameSiteRequest,
    queries: [],
    sqlErrors: [],
    fetches: [],
  };
  for (const [userId, orgId, name, province] of OFFICERS) {
    await sql`insert into government_orgs (id, name, province, demo) values (${orgId}, ${name}, ${province}, 0)`;
    await sql`insert into profiles (user_id, role, gov_province) values (${userId}, 'government', ${province})`;
    await sql`insert into government_members (user_id, org_id, status, read_only) values (${userId}, ${orgId}, 'active', 1)`;
  }
});

beforeEach(() => {
  const bag = state();
  bag.userId = "";
  bag.twoFactor = false;
  bag.request = { secFetchSite: "same-origin", secFetchDest: "document", secFetchMode: "navigate", method: "GET" };
  bag.queries = [];
  bag.sqlErrors = [];
  bag.fetches = [];
  delete process.env.POSTHOG_FLAGS_KEY;
  delete process.env.POSTHOG_HOST;
  delete process.env.VITE_PUBLIC_POSTHOG_KEY;
  delete process.env.FEATURE_PRODUCT_EVENTS;
  delete process.env.VITE_FEATURE_PRODUCT_EVENTS;
  delete process.env.FEATURE_COPARENT_LINK;
  delete process.env.FEATURE_COPARENT_EMAIL;
  delete process.env.FEATURE_MFA_ALL_DESKS;
  process.env.FEATURE_WAITLIST_SPOTS = "1";
  globalThis.fetch = async (url) => {
    const href = String(url);
    bag.fetches.push(href);
    if (!href.startsWith("https://photon.komoot.io/api/")) {
      throw new Error(`Unexpected network call: ${href.slice(0, 80)}`);
    }
    return new Response(
      JSON.stringify({
        features: [
          {
            geometry: { coordinates: [-94.0, 64.0] },
            properties: { name: "Postal area", state: "Territory", country: "Canada", countrycode: "CA", type: "postcode" },
          },
        ],
      }),
      { status: 200, headers: { "content-type": "application/json" } },
    );
  };
});

after(async () => {
  hooks.deregister();
  await state().pg.close();
  delete globalThis[key];
});

async function clearSearches() {
  await state().sql`delete from saved_searches`;
  await state().sql`delete from government_audit`;
  state().queries = [];
  state().sqlErrors = [];
}

async function saveSearch(userId, place, ageGroup) {
  await state().sql`
    insert into profiles (user_id, role) values (${userId}, 'parent')
    on conflict (user_id) do update set role = 'parent'
  `;
  state().userId = userId;
  state().twoFactor = false;
  const result = await joinAreaWaitlist({ data: { place, radiusKm: 10, ageGroup } });
  assert.equal(result.ok, true, `join ${place} failed: ${JSON.stringify(result)}`);
  return result;
}

async function openDemand(userId, locale = "en") {
  state().userId = userId;
  state().twoFactor = true;
  state().request = { secFetchSite: "same-origin", secFetchDest: "document", secFetchMode: "navigate", method: "GET" };
  const page = await loadGovDeskPage({ data: { leaf: "demand", locale } });
  assert.equal(state().sqlErrors.length, 0, JSON.stringify(state().sqlErrors));
  assert.ok(demandQueries().length > 0, "Saved-search demand query did not run");
  return page;
}

async function exportDemand(userId) {
  state().userId = userId;
  state().twoFactor = true;
  state().request = { secFetchSite: "same-origin", secFetchDest: "empty", secFetchMode: "cors", method: "POST" };
  const result = await exportGovDeskCsv({ data: { leaf: "demand", locale: "en" } });
  assert.equal(state().sqlErrors.length, 0, JSON.stringify(state().sqlErrors));
  assert.equal(result.ok, true, JSON.stringify(result));
  return String(result.csv).replace(/^\uFEFF/, "");
}

function rowsOf(page) {
  return (page.table?.rows ?? []).map((row) => ({
    fsa: String(row.cells[0] ?? ""),
    age: String(row.cells[1] ?? ""),
    n: row.cells[2],
  }));
}

function assertDesk(page, province, expected) {
  assert.equal(page.province, province);
  assert.equal(page.leaf, "demand");
  const rows = rowsOf(page);
  for (const row of rows) {
    const territory = provinceFromPostalCode(row.fsa);
    assert.equal(
      territory,
      province,
      `${province} desk received ${row.fsa} (${row.age}), which belongs to ${territory ?? "no territory"}`,
    );
  }
  const seen = rows.map((row) => `${row.fsa}|${row.age}|${row.n === null || row.n === undefined ? "hidden" : row.n}`).sort();
  assert.deepEqual(seen, [...expected].sort());
}

test("a parent postal join stores the code the demand desk later groups", async () => {
  await clearSearches();
  const joined = await saveSearch("parent-nu-store", "X0A 0H0", "infant");
  const stored = await state().sql`select postal_code, age_band, kind from saved_searches where id = ${joined.id}`;
  assert.equal(stored[0].postal_code, "X0A 0H0");
  assert.equal(stored[0].age_band, "infant");
  assert.equal(stored[0].kind, "waitlist_area");
  assert.equal(provinceFromPostalCode(stored[0].postal_code), "NU");
  const city = await saveSearch("parent-nu-city", "Iqaluit", "toddler");
  const cityRow = await state().sql`select postal_code from saved_searches where id = ${city.id}`;
  assert.equal(cityRow[0].postal_code, null);
});

test("five or more saved searches in the other territory are not counted on this desk", async () => {
  await clearSearches();
  const nunavut = [
    ["parent-x0a-1", "X0A 0H0"],
    ["parent-x0a-2", "x0a 0h0"],
    ["parent-x0a-3", "x0a0h0"],
    ["parent-x0a-4", "X0A0H0"],
    ["parent-x0a-5", "X0A 0H0"],
  ];
  for (const [userId, place] of nunavut) await saveSearch(userId, place, "toddler");
  await state().sql`update saved_searches set postal_code = ${" x0a 0h0 "} where user_id = ${"parent-x0a-5"}`;
  for (let index = 1; index <= 5; index += 1) await saveSearch(`parent-x0b-${index}`, "X0B 0C0", "infant");
  for (let index = 1; index <= 5; index += 1) await saveSearch(`parent-x0c-${index}`, "X0C 0A0", "preschool");
  for (let index = 1; index <= 6; index += 1) await saveSearch(`parent-x1a-${index}`, "X1A 1N6", "any");
  await state().sql`update saved_searches set postal_code = ${"x1a1n6"} where user_id = ${"parent-x1a-6"}`;
  for (let index = 1; index <= 5; index += 1) await saveSearch(`parent-x0e-${index}`, "X0E 0A1", "toddler");
  for (let index = 1; index <= 5; index += 1) await saveSearch(`parent-m5v-${index}`, "M5V 2T6", "infant");
  await saveSearch("parent-r3c", "R3C 0A1", "toddler");

  const nt = await openDemand("officer-nt");
  assertDesk(nt, "NT", ["X1A|any|6", "X0E|toddler|5"]);
  const nu = await openDemand("officer-nu", "fr");
  assertDesk(nu, "NU", ["X0A|toddler|5", "X0B|infant|5", "X0C|preschool|5"]);
  const on = await openDemand("officer-on");
  assertDesk(on, "ON", ["M5V|infant|5"]);
  const mb = await openDemand("officer-mb");
  assertDesk(mb, "MB", ["R3C|toddler|hidden"]);

  const ntCsv = await exportDemand("officer-nt");
  assert.match(ntCsv, /X1A,any,6/);
  assert.match(ntCsv, /X0E,toddler,5/);
  assert.equal(ntCsv.includes("X0A"), false);
  assert.equal(ntCsv.includes("X0B"), false);
  assert.equal(ntCsv.includes("X0C"), false);
  assert.equal(ntCsv.includes("M5V"), false);
  assert.equal(ntCsv.includes("R3C"), false);
  const nuCsv = await exportDemand("officer-nu");
  assert.match(nuCsv, /X0A,toddler,5/);
  assert.match(nuCsv, /X0B,infant,5/);
  assert.match(nuCsv, /X0C,preschool,5/);
  assert.equal(nuCsv.includes("X1A"), false);
  assert.equal(nuCsv.includes("X0E"), false);
});

test("a smaller saved-search group in the other territory is omitted, not listed with a hidden count", async () => {
  await clearSearches();
  await saveSearch("parent-small-x0a", "X0A 0H0", "infant");
  await saveSearch("parent-small-x0b", "X0B 0C0", "toddler");
  await saveSearch("parent-small-x0c", "X0C 0A0", "preschool");
  await saveSearch("parent-small-x1a", "X1A 1N6", "any");
  await saveSearch("parent-small-x0e", "X0E 0A1", "infant");
  await saveSearch("parent-small-city", "Iqaluit", "preschool");

  const nt = await openDemand("officer-nt");
  assertDesk(nt, "NT", ["X1A|any|hidden", "X0E|infant|hidden"]);
  const nu = await openDemand("officer-nu");
  assertDesk(nu, "NU", ["X0A|infant|hidden", "X0B|toddler|hidden", "X0C|preschool|hidden"]);
  const ntCsv = await exportDemand("officer-nt");
  assert.match(ntCsv, /X1A,any,/);
  assert.match(ntCsv, /X0E,infant,/);
  assert.equal(ntCsv.includes("X0A"), false);
  assert.equal(ntCsv.includes("X0B"), false);
  assert.equal(ntCsv.includes("X0C"), false);
  const nuCsv = await exportDemand("officer-nu");
  assert.equal(nuCsv.includes("X1A"), false);
  assert.equal(nuCsv.includes("X0E"), false);
});

test("a parent, a signed-out caller, a government session without the second factor, and a cross-site call do not receive demand rows", async () => {
  await clearSearches();
  await saveSearch("parent-gate", "X0A 0H0", "infant");
  state().queries = [];

  state().userId = "parent-gate";
  state().twoFactor = true;
  await assert.rejects(() => loadGovDeskPage({ data: { leaf: "demand", locale: "en" } }), /Not authorized/);
  assert.equal(demandQueries().length, 0);

  state().userId = "";
  await assert.rejects(() => loadGovDeskPage({ data: { leaf: "demand", locale: "en" } }), /Not authenticated/);
  assert.equal(demandQueries().length, 0);

  state().userId = "officer-nt";
  state().twoFactor = false;
  await assert.rejects(() => loadGovDeskPage({ data: { leaf: "demand", locale: "en" } }), /Two-factor verification required/);
  assert.equal(demandQueries().length, 0);

  state().userId = "officer-nt";
  state().twoFactor = true;
  state().request = { secFetchSite: "cross-site", secFetchDest: "empty", secFetchMode: "cors", method: "POST" };
  await assert.rejects(() => exportGovDeskCsv({ data: { leaf: "demand", locale: "en" } }), /cross-site/);
  assert.equal(demandQueries().length, 0);
  assert.equal(state().fetches.length, 0);
});
