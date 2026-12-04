/**
 * Server-rendered desks keep the same auth and role checks. Source-level
 * checks here; scripts/desk-ssr-guard.mjs fetches the real server HTML as a
 * guest, a parent and a daycare (CI: Desk SSR and performance workflow).
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";

const read = (rel) => readFileSync(new URL(`../${rel}`, import.meta.url), "utf8");

test("role chrome carries only five public fields of the signed-in account, never a token", () => {
  const route = read("src/lib/server/role-route.ts");
  const shape = route.slice(route.indexOf("export type SsrSessionUser"), route.indexOf("};", route.indexOf("export type SsrSessionUser")));
  for (const field of ["id", "name", "email", "image", "emailVerified"]) assert.match(shape, new RegExp(`${field}:`));
  assert.doesNotMatch(shape, /token|sessionId|expires/);
  const builder = route.slice(route.indexOf("export function ssrSessionUser"), route.indexOf("async function computeRoleChrome"));
  assert.doesNotMatch(builder, /token|sessionId/);
  // Same steps as getSessionUser: the session, then the view-as aware user for the role.
  assert.match(route, /const session = await getVerifiedAuthSession\(bearerFrom\(req, bearer\)\);/);
  assert.match(route, /user: await effectiveSessionUser\(session\)/);
  // Guests, degraded and guest-view requests return EMPTY / DEGRADED (no sessionUser).
  const empty = route.slice(route.indexOf("const EMPTY"), route.indexOf("};", route.indexOf("const EMPTY")));
  assert.doesNotMatch(empty, /sessionUser/);
});

test("the server's account is only a stand-in while the browser's session is still loading", () => {
  const hook = read("src/lib/auth/use-current-user.ts");
  assert.match(hook, /if \(signedOut\) return \{ user: null, isPending: false \};/);
  assert.match(hook, /if \(mapped\) return \{ user: mapped, isPending: false \};/);
  assert.match(hook, /const lastUser = seenUser \?\? ssrUser;/);
  // A resolved "signed out" from the browser wins over the server copy.
  assert.match(hook, /return \{ user: null, isPending: false \};\n\}/);
  assert.match(read("src/routes/__root.tsx"), /<SsrSessionUserProvider user=\{usesSsrSessionUser\(pathname\) \? sessionUser : null\} guestView=\{guestView\}>/);
});

test("desk loaders read only through auth-checked server functions and are used only for the same viewer", () => {
  const parent = read("src/routes/parent.tsx");
  assert.match(parent, /beforeLoad: parentBeforeLoad/);
  assert.match(parent, /return beforeLoadPrivate\(privateReturnPath\(location\), context\.roleChrome\);/);
  assert.match(parent, /initialFamily=\{loaded\.viewerId === user\.id \? loaded\.family : null\}/);
  assert.match(parent, /initialExtras=\{loaded\.viewerId === user\.id \? loaded\.extras : null\}/);
  const firstPaint = read("src/lib/server/parent-first-paint.ts");
  assert.match(firstPaint, /\.middleware\(\[authMiddleware\]\)/);
  assert.match(firstPaint, /viewerId: context\.userId/);
  assert.match(parent, /row && row\.viewerId === family\.viewerId/);
  const desk = read("src/components/parent-desk.tsx");
  assert.match(desk, /const seed = initialFamily && user\?\.id && initialFamily\.viewerId === user\.id \? initialFamily : null;/);
  const provider = read("src/routes/provider.tsx");
  assert.match(provider, /beforeLoad: providerBeforeLoad,\n {2}loader: providerLoader,/);
  assert.match(provider, /if \(typeof window !== "undefined"\) return \{ viewerId: null, first: null \};/);
  assert.match(provider, /const ssrFirst = ssr\?\.first && ssrComplete && ssr\.viewerId && ssr\.viewerId === user\?\.id && !childRoute \? ssr\.first : null;/);
  assert.match(provider, /first\.desk\.viewerId !== first\.viewerId/);
  const providerFirst = read("src/lib/server/provider-first-paint.ts");
  assert.match(providerFirst, /\.middleware\(\[authMiddleware\]\)/);
  const family = read("src/lib/server/family.ts");
  const getProvider = family.slice(family.indexOf("export const getProvider = createServerFn"));
  assert.match(getProvider.slice(0, 200), /\.middleware\(\[authMiddleware\]\)/);
  assert.match(getProvider, /viewerId: context\.userId,/);
});

test("search keeps unchanged result rows and builds only the rail it shows", () => {
  const rails = read("src/components/facility-type-rail-list.tsx");
  const search = read("src/routes/search.tsx");
  assert.match(rails, /<StackResults items=\{stackItems\}/);
  assert.match(rails, /const StackCards = memo\(function StackCards/);
  assert.match(rails, /<Suspense fallback=\{null\}>\s*<StackCards \{\.\.\.props\} start=\{STACK_FIRST_SCREEN\} \/>/);
  assert.match(rails, /const needed = layout === "stack" \? \(active \? \[active\] : \[\]\) : kinds;/);
  assert.match(search, /setItems\(\(rows\) => keepUnchangedRows\(rows, result\.items\)\)/);
  assert.match(search, /const visualItems = useMemo\(/);
  assert.match(read("src/components/daycare-card.tsx"), /export const DaycareCard = memo\(function DaycareCard/);
  // Every card is still server-rendered: nothing is dropped from the HTML.
  assert.doesNotMatch(rails, /stackItems\.slice\(0, \d+\)\.map/);
});

test("off-screen card photos do not turn; parent home holds room for open spots", () => {
  const carousel = read("src/components/photo-carousel.tsx");
  // Cards in rows pass "still": their photos never turn on a timer at all.
  assert.match(carousel, /const onScreen = useOnScreen\(frame, list\.length > 1 && !still\);/);
  assert.match(carousel, /if \(still \|\| list\.length < 2 \|\| !onScreen\) return;/);
  assert.match(carousel, /<div ref=\{frame\} className=\{cn\("ke-photo-frame/);
  const desk = read("src/components/parent-desk.tsx");
  assert.match(desk, /\{explore\.length \? null : <OpenSpotsPlaceholder \/>\}/);
  assert.match(desk, /className=\{explore\.length \? undefined : "min-h-\[11rem\]"\} data-ke="parent-home-matches-placeholder"/);
});

test("review fixes: complete Today seed only, folded banner in the first HTML, seed survives a repeated effect", async () => {
  const provider = read("src/routes/provider.tsx");
  assert.match(provider, /ssr\?\.first\?\.desk && ssr\.first\.requests && ssr\.first\.tours && ssr\.first\.pipeline && ssr\.first\.leads/);
  assert.match(provider, /const ssrFirst = ssr\?\.first && ssrComplete && /);
  const first = read("src/lib/server/provider-first-paint.ts");
  assert.match(first, /hiddenFor: parseBannerHiddenDay\(getCookie\(HEALTH_BANNER_HIDDEN_COOKIE\)\)/);
  assert.match(provider, /<HealthBannerSeedProvider seed=\{ssrFirst\?\.healthBanner \?\? null\}>/);
  const banner = read("src/components/email-code-setting.tsx");
  assert.match(banner, /const initial = given \?\? seeded;/);
  assert.match(banner, /hiddenFor: initial\.hiddenFor \?\? null/);
  assert.match(banner, /function writeBannerHidden\(day: string \| null\): void \{\n {2}writeBannerCookie\(day\);/);
  const policy = await import("../src/lib/second-factor-policy.ts");
  assert.equal(policy.parseBannerHiddenDay("2026-12-15"), "2026-12-15");
  assert.equal(policy.parseBannerHiddenDay("<script>"), null);
  assert.equal(policy.parseBannerHiddenDay(undefined), null);
  const scoped = await import("../src/lib/account-scoped-storage.ts");
  assert.deepEqual([...scoped.ACCOUNT_SCOPED_COOKIES], [policy.HEALTH_BANNER_HIDDEN_COOKIE]);
  const desk = read("src/components/parent-desk.tsx");
  assert.match(desk, /if \(seededFor\.current === viewer\) return;\n {4}seededFor\.current = viewer;/);
});

test("search start-up: copy is read once at the root; cards skip store watches and off-screen layout", () => {
  const copy = read("src/lib/use-copy.ts");
  assert.match(copy, /return shared \?\? useOwnCopy\(\);/);
  assert.match(copy, /return useMemo\(\(\) => \(\{ locale, t \}\), \[locale, t\]\);/);
  const root = read("src/routes/__root.tsx");
  assert.match(root, /<CopyProvider value=\{copy\}>\s*<SsrSessionUserProvider/);
  const card = read("src/components/daycare-card.tsx");
  assert.match(card, /useAppStore\(\(s\) => \(searchCardOrigin \? null : s\.origin\)\)/);
  assert.doesNotMatch(card, /useAppStore\(\(s\) => s\.sort\)/);
  const rails = read("src/components/facility-type-rail-list.tsx");
  assert.match(rails, /\[&>\*:nth-child\(n\+7\)\]:\[content-visibility:auto\]/);
  assert.match(rails, /export const STACK_FIRST_SCREEN = 6;/);
});

test("only the two desks use the server account on the first render", async () => {
  const src = read("src/lib/auth/use-current-user.ts");
  const body = src.slice(src.indexOf("export function usesSsrSessionUser"), src.indexOf("export function SsrSessionUserProvider"));
  const re = new RegExp(body.match(/return \/(.+)\/\.test/)[1]);
  for (const path of ["/parent", "/fr/parent", "/provider", "/provider/leads"]) assert.ok(re.test(path), path);
  for (const path of ["/account", "/", "/search", "/parents", "/providers", "/fr/account"]) assert.ok(!re.test(path), path);
});
