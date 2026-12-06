import assert from "node:assert/strict";
import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { INDIA_COPY, INDIA_COPY_KEYS } from "../src/lib/india/copy.ts";
import {
  INDIA_BASE_PATH,
  INDIA_ROUTE_IDS,
  indiaCentreHref,
  indiaCentreId,
  indiaGateState,
  indiaHref,
  indiaLanguageParam,
  indiaScreenShown,
  isIndiaRouteId,
  isIndiaSurfacePath,
} from "../src/lib/india/surface.ts";
import {
  PAUSABLE_FLOWS,
  guardMarketRequest,
  marketPause,
  marketPauseKey,
} from "../src/lib/jurisdictions/index.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(join(root, rel), "utf8");

const BOTH = ["CA", "IN"];
const CA_ONLY = ["CA"];
const IN_ACCOUNT = { stored: { market: "IN", cityId: "bengaluru", confirmedBy: "admin" } };
const CA_ACCOUNT = { stored: null };
const OPEN = marketPause(
  "IN",
  PAUSABLE_FLOWS.map((flow) => ({ key: marketPauseKey("IN", flow), value: "open" })),
);

const ROUTE_FILES = ["src/routes/in.tsx", "src/routes/in_.centres.$centreId.tsx", "src/routes/in_.tours.tsx"];
const SCREENS = "src/components/india-screens.tsx";
const SERVER = "src/lib/server/india.ts";

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else out.push(path);
  }
  return out;
}

/** Every route id in the generated route tree. */
function allRouteIds() {
  return [...new Set([...read("src/routeTree.gen.ts").matchAll(/^\s+id: '([^']+)'/gm)].map((m) => m[1]))];
}

/** The body of one exported server function. */
function serverFn(name) {
  const text = read(SERVER);
  const at = text.indexOf(`export const ${name} = createServerFn`);
  assert.ok(at > 0, name);
  const next = text.indexOf("\nexport ", at + 1);
  return text.slice(at, next < 0 ? undefined : next);
}

// --------------------------------------------------------- which paths

test("only /in and paths under /in/ are the India surface; no Canadian path is", () => {
  assert.equal(INDIA_BASE_PATH, "/in");
  for (const path of ["/in", "/in/", "/in/tours", "/in/centres/syn-blr-a", "/in?hl=kn", "/in#top", "/IN", "/In/Tours"]) {
    assert.equal(isIndiaSurfacePath(path), true, path);
  }
  for (const path of [
    "/",
    "/inbox",
    "/inbox/abc",
    "/invoices",
    "/invite/token",
    "/index",
    "/india",
    "/in-home",
    "/fr/in",
    "/fr",
    "/provider",
    "/parent",
    "/admin",
    "/gov",
    "/search?market=IN",
    "/?region=in",
    "",
    null,
    undefined,
    7,
  ]) {
    assert.equal(isIndiaSurfacePath(path), false, String(path));
  }
});

test("the India screens are exactly three routes, and every other route id is Canadian", () => {
  assert.deepEqual([...INDIA_ROUTE_IDS], ["/in", "/in_/centres/$centreId", "/in_/tours"]);
  const ids = allRouteIds();
  assert.ok(ids.length > 300, `parsed ${ids.length} route ids`);
  for (const id of INDIA_ROUTE_IDS) assert.ok(ids.includes(id), `${id} is in the route tree`);
  const india = ids.filter((id) => isIndiaRouteId(id)).sort();
  assert.deepEqual(india, [...INDIA_ROUTE_IDS].sort());
  // The desks and pages named by the main session, and their French twins.
  for (const id of ["/", "/provider", "/parent", "/inbox", "/admin", "/gov", "/search", "/login", "/fr", "/fr/", "/inbox/$id", "/invoices", "/invite/$token", "__root__"]) {
    assert.equal(isIndiaRouteId(id), false, id);
  }
  // The route files exist under the names the tree imports.
  const tree = read("src/routeTree.gen.ts");
  for (const file of ROUTE_FILES) {
    const name = file.replace("src/routes/", "").replace(/\.tsx$/, "");
    assert.ok(tree.includes(`from './routes/${name}'`), name);
  }
  // No other route file starts with "in." or "in_.".
  const files = readdirSync(join(root, "src/routes")).filter((name) => /^in(_?\.)/.test(name)).sort();
  assert.deepEqual(files, ["in.tsx", "in_.centres.$centreId.tsx", "in_.tours.tsx"]);
});

test("an India screen counts as shown only after its loader succeeded", () => {
  assert.equal(indiaScreenShown([{ routeId: "__root__", status: "success" }, { routeId: "/in", status: "success" }]), true);
  assert.equal(indiaScreenShown([{ routeId: "/in_/tours", status: "success" }]), true);
  // India closed: the loader throws not-found, so the 404 at /in keeps the Canadian page furniture.
  for (const status of ["notFound", "error", "pending", "redirected", undefined]) {
    assert.equal(indiaScreenShown([{ routeId: "__root__", status: "success" }, { routeId: "/in", status }]), false, String(status));
  }
  // Every Canadian screen, whatever its state.
  for (const routeId of allRouteIds().filter((id) => !isIndiaRouteId(id))) {
    assert.equal(indiaScreenShown([{ routeId: "__root__", status: "success" }, { routeId, status: "success" }]), false, routeId);
  }
  for (const empty of [[], null, undefined]) assert.equal(indiaScreenShown(empty), false);
});

// ------------------------------------------------- what a screen shows

test("each guard answer maps to one screen state, and a closed India is the plain 404", () => {
  const ask = (input) => indiaGateState(guardMarketRequest({ surface: "IN", cityId: "bengaluru", ...input }));
  // India off: not found for every caller and action.
  for (const account of [undefined, IN_ACCOUNT]) {
    for (const capability of ["browseListings", "tourRequests", "providerTourReply"]) {
      assert.equal(ask({ available: CA_ONLY, account, capability, pause: OPEN }), "not-found");
    }
  }
  // India on.
  assert.equal(ask({ available: BOTH, capability: "browseListings" }), "ok");
  assert.equal(ask({ available: BOTH, account: IN_ACCOUNT, capability: "tourRequests", pause: OPEN }), "ok");
  assert.equal(ask({ available: BOTH, account: IN_ACCOUNT, capability: "tourRequests" }), "paused");
  assert.equal(ask({ available: BOTH, capability: "tourRequests", pause: OPEN }), "sign-in");
  assert.equal(ask({ available: BOTH, account: CA_ACCOUNT, capability: "browseListings" }), "wrong-market");
  assert.equal(ask({ available: BOTH, capability: "browseListings", cityId: "pune" }), "city-not-served");
  // An action that is off for India (payments, child profiles) is not found, not explained.
  for (const capability of ["payments", "subscriptions", "childProfiles", "messaging", undefined]) {
    assert.equal(ask({ available: BOTH, account: IN_ACCOUNT, capability, pause: OPEN }), "not-found", String(capability));
  }
  assert.equal(ask({ available: BOTH, capability: "browseListings", env: { INDIA_PILOT_CITY: "bangalore" } }), "not-found");
});

test("India links stay inside /in and keep the language", () => {
  assert.equal(indiaHref("/"), "/in");
  assert.equal(indiaHref("/", "kn"), "/in?hl=kn");
  assert.equal(indiaHref("/tours", "kn-IN"), "/in/tours?hl=kn");
  assert.equal(indiaHref("tours"), "/in/tours");
  assert.equal(indiaCentreHref("syn-blr-a", "kn"), "/in/centres/syn-blr-a?hl=kn");
  for (const other of [null, undefined, "", "en", "fr", "hi", "KN", 1, {}]) {
    assert.equal(indiaLanguageParam(other), null, String(other));
    assert.equal(indiaHref("/", other), "/in");
  }
  assert.equal(indiaCentreId("syn-blr-a"), "syn-blr-a");
  for (const bad of ["", "a/b", "../x", "a b", "x".repeat(65), null, 5, "a?b"]) {
    assert.equal(indiaCentreId(bad), null, String(bad));
  }
});

// ------------------------------------------------------ server functions

test("every India server function asks the guard first, and a closed India reads nothing", () => {
  const server = read(SERVER);
  const gate = server.slice(server.indexOf("async function indiaGate"), server.indexOf("export type IndiaHomeData"));
  // The closed switch is the first thing asked: before the session, the database and the store.
  const closed = gate.indexOf("if (!available.includes(SURFACE)) return null;");
  assert.ok(closed > 0);
  for (const later of ['import("@/lib/auth/verify.server")', 'import("@/lib/db")', 'import("@/lib/server/india-store")', "getSessionUser("]) {
    assert.ok(gate.indexOf(later) > closed, later);
  }
  assert.match(gate, /const available = marketsOn\(\);/);
  assert.match(server, /const SURFACE: CountryCode = "IN";/);
  assert.match(gate, /surface: SURFACE,/);
  // The market comes from the account. Nothing from the request picks it.
  assert.match(gate, /const account = user \? \{ stored \} : null;/);
  for (const banned of [/getRequest/, /headers\.get\(/, /searchParams/, /x-vercel-ip/i, /cf-ipcountry/i, /accept-language/i, /cookie/i]) {
    assert.doesNotMatch(server, banned, String(banned));
  }

  const fns = ["loadIndiaHome", "loadIndiaCentre", "requestIndiaTour", "loadIndiaTours", "replyIndiaTour", "cancelIndiaTour"];
  const exported = [...server.matchAll(/export const (\w+) = createServerFn/g)].map((m) => m[1]);
  assert.deepEqual(exported, fns);
  for (const name of fns) {
    const body = serverFn(name);
    // Session-only middleware. authMiddleware is the Canadian surface and would refuse an India account.
    assert.match(body, /\.middleware\(\[sessionBearerMiddleware\]\)/, name);
    const handler = body.slice(body.indexOf(".handler("));
    const gateCall = handler.indexOf("const gate = await indiaGate(context.bearerToken);");
    assert.ok(gateCall > 0, name);
    assert.match(handler, /if \(!gate(?: \|\| !data\.centreId)?\) return \{ (?:ok: false, )?state: "not-found" \};/, name);
    // Nothing is read from the store before the guard has answered.
    const firstStore = handler.search(/import\("@\/lib\/server\/india-store"\)/);
    assert.ok(firstStore < 0 || firstStore > handler.indexOf("await gate.state("), name);
  }
  assert.doesNotMatch(server, /\.middleware\(\[authMiddleware/);
  assert.doesNotMatch(server, /import \{[^}]*\bauthMiddleware\b/);
});

test("each action names its own capability, needs a signed-in India account, and checks the form", () => {
  const request = serverFn("requestIndiaTour");
  assert.match(request, /method: "POST"/);
  assert.match(request, /if \(gate\.userId === null\) return \{ ok: false, state: "sign-in" \};/);
  assert.match(request, /await gate\.state\("tourRequests"\)/);
  assert.match(request, /if \(!data\.adult\) return \{ ok: false, state: "ok", errors: \["adult"\] \};/);
  assert.match(request, /parseTourRequest\(data\.form, gate\.listing\.today\)/);
  // The adult box and the form are checked before anything is stored.
  assert.ok(request.indexOf("if (!data.adult)") < request.indexOf("createTourRequest("));
  assert.ok(request.indexOf("parseTourRequest(") < request.indexOf("createTourRequest("));
  assert.match(request, /parentUserId: gate\.userId,/);

  const reply = serverFn("replyIndiaTour");
  assert.match(reply, /method: "POST"/);
  assert.match(reply, /await gate\.state\("providerTourReply"\)/);
  assert.match(reply, /parseTourReply\(data\.reply, gate\.listing\.today\)/);
  assert.match(reply, /responderUserId: gate\.userId,/);

  const cancel = serverFn("cancelIndiaTour");
  assert.match(cancel, /method: "POST"/);
  assert.match(cancel, /parentUserId: gate\.userId,/);

  // Reading earlier requests does not depend on the pause, and a guest gets "sign-in".
  const tours = serverFn("loadIndiaTours");
  assert.match(tours, /await gate\.state\("browseListings"\)/);
  assert.match(tours, /if \(gate\.userId === null\) return \{ state: "sign-in" \};/);
  assert.match(tours, /listTourRequestsForParent\(gate\.sql, viewerUserId\)/);
  assert.match(tours, /listTourRequestsForMember\(gate\.sql, viewerUserId\)/);

  // The caller's id always comes from the session, never from the request body.
  const server = read(SERVER);
  assert.doesNotMatch(server, /data\.(userId|parentUserId|responderUserId|market|cityId)/);
  // Fake staging data is hidden in production by the server, not by the page.
  assert.match(server, /production: String\(process\.env\.VERCEL_ENV \|\| ""\)\.trim\(\)\.toLowerCase\(\) === "production",/);
  // The server functions name no table. Rows go through the India store.
  assert.doesNotMatch(server, /\b(in_centres|in_centre_members|in_tour_requests|in_tour_replies|account_markets|market_controls)\b/);
  assert.doesNotMatch(server, /\bselect\b[^\n]*\bfrom\b|\binsert into\b/i);
});

// ------------------------------------------------------------- routes

test("each India route is the normal 404 while India is closed, and is never indexed", () => {
  for (const file of ROUTE_FILES) {
    const text = read(file);
    assert.match(text, /if \(data\.state === "not-found"\) throw notFound\(\);/, file);
    assert.match(text, /\{ name: "robots", content: "noindex, nofollow" \}/, file);
    // The language is the only search value read, and it only picks words.
    assert.match(text, /validateSearch: \(search: Record<string, unknown>\): \{ hl\?: "kn" \} =>/, file);
    assert.doesNotMatch(text, /search\.(market|country|region|city)/, file);
    // No Canadian shell, copy or desk code on an India route.
    const imports = [...text.matchAll(/from "([^"]+)"/g)].map((m) => m[1]).sort();
    assert.deepEqual(
      imports,
      ["@/components/india-screens", "@/lib/india/surface", "@/lib/server/india", "@tanstack/react-router"],
      file,
    );
  }
  assert.match(read("src/routes/in.tsx"), /createFileRoute\("\/in"\)/);
  assert.match(read("src/routes/in_.centres.$centreId.tsx"), /createFileRoute\("\/in_\/centres\/\$centreId"\)/);
  assert.match(read("src/routes/in_.tours.tsx"), /createFileRoute\("\/in_\/tours"\)/);
  // The smoke run proves the 404 against a real server with the switch closed.
  const smoke = read("scripts/e2e-smoke.mjs");
  assert.match(smoke, /for \(const indiaPath of \["\/in", "\/in\/tours", "\/in\/centres\/syn-blr-a", "\/in\?hl=kn"\]\)/);
  assert.match(smoke, /india-closed-404:\$\{indiaPath\}`, \(indiaResp\?\.status\(\) \?\? 0\) === 404/);
});

test("the India screens use India's words only and link nowhere Canadian except home and sign-in", () => {
  const text = read(SCREENS);
  const imports = [...text.matchAll(/from "([^"]+)"/g)].map((m) => m[1]);
  for (const from of imports) {
    assert.match(
      from,
      /^(react|@tanstack\/react-router|lucide-react|@\/components\/(brand-mark|ui\/button)|@\/lib\/india\/(copy|format|surface|tour-rules)|@\/lib\/server\/(india|india-store))$/,
      from,
    );
  }
  for (const banned of [/useCopy/, /copy-en|copy-fr/, /@\/components\/shell/, /posthog/i, /toast/, /(?<![.\w])t\("/]) {
    assert.doesNotMatch(text, banned, String(banned));
  }
  // Every link is built by indiaHref / indiaCentreHref, apart from Canada home and sign-in.
  const hrefs = [...text.matchAll(/href[=:]\s*\{?\s*([^\s}>,]+)/g)]
    .map((m) => m[1])
    .filter((value) => value !== "string");
  assert.ok(hrefs.length >= 10);
  for (const href of hrefs) {
    assert.match(href, /^(indiaHref\(|indiaCentreHref\(|block\.href|"\/"$|`\/login\?next=\$\{encodeURIComponent\(indiaHref\()/, href);
  }
  // Every copy key a screen asks for exists in both languages.
  const keys = new Set([...text.matchAll(/(?:copy\.t\(|title: |body: |next: )"([A-Za-z]+)"/g)].map((m) => m[1]));
  assert.ok(keys.size >= 45, `found ${keys.size} keys`);
  for (const key of keys) {
    assert.ok(INDIA_COPY_KEYS.includes(key), key);
    assert.ok(INDIA_COPY["kn-IN"][key], key);
  }
  // The form sends only the fields the pilot collects, plus the adult box.
  assert.match(text, /form: \{ centreId: data\.centre\.id, adultName, contactPhone, contactEmail, preferredDate, preferredSlot \},/);
  assert.match(text, /type="checkbox" name="adult"/);
  assert.doesNotMatch(text, /<textarea/);
  assert.doesNotMatch(text, /name="(child|note|message|comment|age|dob)/i);
  // The page language is set on the India container, and it marks the market for tests.
  assert.match(text, /lang=\{copy\.tag\}/);
  assert.match(text, /data-market="IN"/);
});

// ------------------------------------------------------------ fixture

test("fake India accounts exist only through the loopback fixture, and get no Canadian record", () => {
  const seed = read("src/routes/api/e2e-seed.ts");
  const gate = seed.indexOf("if (!e2eLoopbackFixtureRequest(request)) return new Response(\"Not found\", { status: 404 });");
  const india = seed.indexOf("const india = (body as { india?: unknown; indiaTours?: unknown }).india;");
  const profile = seed.indexOf("insert into profiles (user_id, role)");
  assert.ok(gate > 0 && india > gate, "the loopback gate comes first");
  assert.ok(india < profile, "the India branch returns before the Canadian profile row is written");
  const branch = seed.slice(india, profile);
  assert.match(branch, /if \(!seeded\) return new Response\("Not found", \{ status: 404 \}\);/);
  assert.match(branch, /return response;/);

  const fixture = read("src/lib/server/india-fixture.server.ts");
  assert.match(fixture, /if \(!marketsOn\(\)\.includes\("IN"\)\) return false;/);
  assert.ok(fixture.indexOf('if (!marketsOn().includes("IN")) return false;') < fixture.indexOf("upsertSyntheticCentre(sql, centre)"));
  assert.match(fixture, /confirmedBy: "admin"/);
  // Names that cannot be mistaken for a real centre.
  for (const name of [...fixture.matchAll(/name: "([^"]+)"/g)].map((m) => m[1])) assert.match(name, /\(test\)$/);
  // The fixture is loaded from the seed route and nowhere else.
  const users = walk(join(root, "src"))
    .filter((file) => /\.(ts|tsx)$/.test(file) && /india-fixture\.server/.test(readFileSync(file, "utf8")))
    .map((file) => relative(root, file).replaceAll("\\", "/"))
    .sort();
  assert.deepEqual(users, ["src/routes/api/e2e-seed.ts"]);
  // The store helpers it uses can only write rows marked fake.
  const store = read("src/lib/server/india-store.ts");
  assert.match(store, /where in_centres\.is_synthetic = true\s+returning id/);
  assert.match(store, /where c\.id = \$1 and c\.is_synthetic = true/);
});

// ------------------------------------------------- the root document

test("root document: Canadian boots are skipped only on a shown India screen, never on a Canadian page", () => {
  const rootDoc = read("src/routes/__root.tsx");
  // One switch, read from the matched routes. Not from the path, a query value, a cookie or a header.
  const assigned = [...rootDoc.matchAll(/const indiaScreen = ([^\n]+)/g)].map((m) => m[1]);
  assert.deepEqual(assigned, ["useRouterState({ select: (s) => indiaScreenShown(s.matches) });"]);
  assert.match(rootDoc, /import \{ indiaScreenShown \} from "@\/lib\/india\/surface";/);
  assert.doesNotMatch(rootDoc, /isIndiaSurfacePath|"\/in"|'\/in'|FEATURE_JURISDICTION|marketsOn|hl=kn/);

  // Exactly these boots are skipped there, each still written once, exactly as before.
  const guarded = [
    "<LocaleChoiceSync />",
    "<FrCaDeviceBoot />",
    "<NativeCommerceStrip />",
    "<PushRegistrationBoot />",
    "<PostHogBoot captureExceptions={posthogErrors} />",
    "<RoleBoot />",
    "<AdultConfirmBoot />",
    "<LiveChatSlot />",
  ];
  for (const element of guarded) {
    assert.equal(rootDoc.split(element).length - 1, 1, element);
    assert.ok(rootDoc.includes(`{indiaScreen ? null : ${element}}`), element);
  }
  assert.ok(rootDoc.includes("{indiaScreen ? null : nativeShell ? null : <GetAlertsPrompt />}"));
  // The after-first-paint group (time zone, offline, tab prefetch, call and video listeners) as one block.
  const group = rootDoc.slice(rootDoc.indexOf("{indiaScreen ? null : (\n"), rootDoc.indexOf("</ViewAsProvider>"));
  for (const element of ["<AfterFirstPaint>", "<TimeZoneBoot />", "<OfflineBoot />", "<TabRoutePrefetch />", "<IncomingCallListener />", "<IncomingVideoAlert />", "</AfterFirstPaint>\n          )}"]) {
    assert.ok(group.includes(element), element);
  }
  assert.match(rootDoc, /<CookieConsentBanner enabled=\{!indiaScreen\}>\s*<Outlet \/>\s*<\/CookieConsentBanner>/);
  assert.equal(rootDoc.split("indiaScreen ? null :").length - 1, 10);
  // Nothing is ever ADDED for India, and nothing else is conditional on it.
  assert.equal((rootDoc.match(/\bindiaScreen\b/g) ?? []).length, 12);
  assert.doesNotMatch(rootDoc, /indiaScreen \? (?!null :)/);
  assert.doesNotMatch(rootDoc.replace("enabled={!indiaScreen}", ""), /indiaScreen &&|!indiaScreen/);
  // The page shell, providers, theme, route progress, the page itself and the toaster are not touched.
  for (const element of ["<CopyProvider value={copy}>", "<AuthProvider>", "<ViewAsProvider>", "<ThemeBoot />", "<RouteProgress />", "<Outlet />", "<KidEaseToaster />", "<Scripts />"]) {
    assert.ok(rootDoc.includes(element), element);
    assert.ok(!rootDoc.includes(`{indiaScreen ? null : ${element}`), element);
  }
  // With the flag false, every guard yields the original element: false for every Canadian route.
  for (const routeId of ["/", "/provider", "/parent", "/inbox", "/admin", "/gov", "/search", "/login"]) {
    assert.equal(indiaScreenShown([{ routeId: "__root__", status: "success" }, { routeId, status: "success" }]), false, routeId);
  }
  // A market refusal is expected control flow, not an alert.
  assert.match(read("src/lib/observe.ts"), /name === "MarketUnavailableError" \|\|/);
});
