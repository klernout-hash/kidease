import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { runInNewContext } from "node:vm";
import {
  accountTiles,
  quickActionCopy,
  selectLiveStatus,
  showGetStarted,
} from "../src/lib/quick-actions.ts";

const read = (file) => readFileSync(new URL(`../${file}`, import.meta.url), "utf8");

test("the floating bar ends at 1024px and is suppressed on spanned displays", () => {
  const css = read("src/components/app-tab-bar.css");
  assert.match(
    css,
    /@media \(width < 1024px\)[\s\S]*?\.ke-floating-tabs[^{}]*\{[^}]*position: fixed/,
  );
  assert.match(
    css,
    /@media \(width >= 1024px\)[\s\S]*?\.ke-floating-tabs[^{}]*\{[^}]*display: none/,
  );
  assert.match(
    css,
    /@media \(horizontal-viewport-segments: 2\)[\s\S]*?\.ke-floating-tabs[^{}]*\{[^}]*display: none/,
  );
  assert.match(css, /\[data-duo-spanned\][^{]*\{[^}]*display: none/);
});

test("account tiles and the Home actions have English and Canadian French copy", () => {
  const labels = (role, locale) => accountTiles[role].map((id) => quickActionCopy[locale][id]);
  assert.deepEqual(labels("parent", "en"), ["Messages", "Tours", "Saved", "Wallet"]);
  assert.deepEqual(labels("provider", "en"), ["Messages", "Tours", "Listing", "Earnings"]);
  assert.deepEqual(labels("parent", "fr"), ["Messages", "Visites", "Favoris", "Portefeuille"]);
  assert.deepEqual(labels("provider", "fr"), ["Messages", "Visites", "Fiche", "Revenus"]);
  for (const copy of Object.values(quickActionCopy)) {
    assert.ok(copy.start);
    for (const id of ["book", "wait", "message"]) assert.ok(copy[id].every(Boolean));
  }
});

test("Home actions show for guests and confirmed new parents only", () => {
  assert.equal(showGetStarted("guest", undefined), true);
  assert.equal(showGetStarted("parent", false), true);
  assert.equal(showGetStarted("parent", true), false);
  assert.equal(showGetStarted("parent", undefined), false);
  assert.equal(showGetStarted("other", false), false);
});

test("today's tour wins, followed by an offer and then an unread message", () => {
  const tour = { id: "tour" };
  const offer = { id: "offer" };
  const message = { id: "message" };
  assert.deepEqual(selectLiveStatus(tour, offer, message), { kind: "tour", value: tour });
  assert.deepEqual(selectLiveStatus(null, offer, message), { kind: "offer", value: offer });
  assert.deepEqual(selectLiveStatus(null, null, message), { kind: "message", value: message });
  assert.equal(selectLiveStatus(null, null, null), null);
});

test("Home resolves the device theme on first paint and uses dark surface tokens", () => {
  const boot = read("public/theme-boot.js");
  for (const pathname of ["/", "/fr", "/account", "/fr/menu"]) {
    const root = { dataset: {}, style: {} };
    runInNewContext(boot, {
      window: {
        location: { pathname },
        matchMedia: () => ({ matches: true }),
        localStorage: { getItem: () => null },
      },
      document: { documentElement: root },
    });
    assert.equal(root.dataset.resolvedTheme, "dark");
  }
  const css = read("src/components/quick-actions.css");
  assert.match(
    css,
    /:has\(:is\(\.ke-home, \.ke-account-tiles\)\) \{[^}]*--color-bg: #101218;[^}]*--color-fg: #f4f1ea;/,
  );
  assert.match(css, /--ke-quick-row: #1c212c;/);
});

test("the loopback seeder writes quick actions before returning the parent or provider session", () => {
  const fixture = read("src/routes/api/e2e-seed.ts");
  assert.ok(
    fixture.indexOf("!e2eLoopbackFixtureRequest(request)") <
      fixture.indexOf("await seedQuickActions"),
  );
  assert.ok(
    fixture.indexOf("await seedQuickActions") <
      fixture.indexOf('if (role !== "admin" && role !== "government") return response'),
  );
});

test("the header and tiles sit on top of the Account settings page, not the old hubs", () => {
  const settings = read("src/components/airbnb-screens.tsx");
  assert.match(settings, /<AccountHeaderTiles role=\{host \? "provider" : "parent"\}/);
  assert.ok(settings.indexOf("<AccountHeaderTiles") < settings.indexOf("<h1>{copy.account}</h1>"));
  assert.doesNotMatch(read("src/routes/account.tsx"), /AccountHeaderTiles/);
  assert.doesNotMatch(read("src/routes/menu.tsx"), /AccountHeaderTiles/);
});
