import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parentRequestsAliasHref } from "../src/lib/locale-search.ts";
import { guardPrivatePath } from "../src/lib/role-access.ts";

const src = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");

test("daycare Requests shows the empty state only when every rendered group is empty", () => {
  const desk = src("src/routes/provider.tsx");
  assert.match(desk, /leads\.length === 0 && tours\.length === 0 && pipeline\.length === 0 && waiting\.length === 0 && later\.length === 0 \?/);
  assert.match(desk, /\{leads\.length \? <DaycareLeadInbox items=\{leads\}[^\n]*\/> : null\}/);
  const inbox = src("src/components/daycare-lead-inbox.tsx");
  assert.match(inbox, /items=\{waiting\}\s+empty=\{items\.length === 0 \? t\("providerRequestsEmpty"\) : ""\}/);
  assert.match(inbox, /<LeadInboxList items=\{later\} empty=""/);
});

test("parent Requests aliases preserve the locale and normal role guard and sign-in return", () => {
  for (const prefix of ["", "/fr"]) {
    const canonical = `${prefix}/parent?tab=requests`;
    for (const suffix of ["", "/"]) {
      assert.equal(parentRequestsAliasHref(`${prefix}/parent/requests${suffix}`), canonical);
    }
    assert.deepEqual(guardPrivatePath({ pathname: canonical, signedIn: false }), {
      kind: "signin", next: canonical,
    });
    assert.deepEqual(guardPrivatePath({ pathname: canonical, signedIn: true, role: "parent" }), { kind: "allow" });
    assert.deepEqual(guardPrivatePath({ pathname: canonical, signedIn: true, role: "provider" }), {
      kind: "home", to: `${prefix}/provider`,
    });
  }
  for (const path of ["/parent", "/fr/parent/daily-feed", "//example.com/parent/requests", "/parent/requests/extra"]) {
    assert.equal(parentRequestsAliasHref(path), null);
  }
  assert.match(src("src/routes/parent.tsx"), /parentRequestsAliasHref\(location\.pathname\);\s+if \(requestsAlias\) throw redirect\(\{ href: requestsAlias, replace: true \}\);/);
  assert.match(src("src/routes/fr.parent.tsx"), /beforeLoad: parentBeforeLoad/);
});
