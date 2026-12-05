// Parent Account hub, option B (Kyle, Dec 5): profile card + four groups of rows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { DESK_GROUPS } from "../src/lib/desk-nav.ts";

const src = (path) => readFileSync(new URL(`../${path}`, import.meta.url), "utf8");
const hub = src("src/components/account-hub.tsx");
const account = src("src/routes/account.tsx");
const en = src("src/lib/copy-en.ts");
const fr = src("src/lib/copy-fr.ts");

function groups() {
  const block = hub.slice(hub.indexOf("export const ACCOUNT_HUB_GROUPS"), hub.indexOf("/** Which account section"));
  return [...block.matchAll(/id: "([a-z]+)", rows: \[([^\]]*)\]/g)].map((m) => ({
    id: m[1],
    rows: [...m[2].matchAll(/"([a-z]+)"/g)].map((r) => r[1]),
  }));
}

test("hub has four groups in the approved order", () => {
  assert.deepEqual(groups(), [
    { id: "family", rows: ["personal", "children"] },
    { id: "account", rows: ["security", "notifications", "wallet"] },
    { id: "prefs", rows: ["language", "privacy"] },
    { id: "support", rows: ["help", "share"] },
  ]);
});

test("Wallet stays; there is no Upgrade or My plan row", () => {
  assert.ok(groups().flatMap((g) => g.rows).includes("wallet"));
  assert.doesNotMatch(hub, /upgrade|navUpgrade|My plan/i);
  assert.match(account, /\["wallet", walletOn\]/);
  assert.match(account, /walletOn = sections\.some/);
});

test("every existing destination stays reachable from the hub", () => {
  const target = hub.slice(hub.indexOf("export const ACCOUNT_HUB_TARGET"), hub.indexOf("const ICON"));
  const map = Object.fromEntries([...target.matchAll(/^\s+([a-z]+): "([a-z]+)"/gm)].map((m) => [m[1], m[2]]));
  assert.deepEqual(map, {
    personal: "profile",
    children: "children",
    security: "security",
    notifications: "alerts",
    wallet: "wallet",
    language: "appearance",
    privacy: "export",
    help: "help",
    share: "refer",
  });
  // Merged pages: Email and SMS rides with Notifications, Documents with Children, Language with Appearance.
  assert.match(account, /section === "alerts" \|\| \(isParentRole && section === "email-sms"\)/);
  assert.match(account, /isParentRole \? emailSmsForm : null/);
  assert.match(account, /section === "children" && user && isParentRole/);
  assert.match(account, /<FamilyVaultPanel signedIn=\{Boolean\(user\)\} \/>\s*<\/div>/);
  assert.match(account, /data-ke="account-language"/);
  assert.match(account, /<LanguageSelect pill \/>/);
  // Old links keep working: every section id is still accepted.
  for (const id of ["alerts", "email-sms", "documents", "appearance", "export", "refer", "security", "wallet", "delete", "children"]) {
    assert.match(account, new RegExp(`section === "${id}"`), id);
  }
});

test("hub rows are 48 to 56px tall, with a preview value on the right", () => {
  assert.match(hub, /min-h-\[52px\]/);
  assert.doesNotMatch(hub, /min-h-(\[(3\d|40|4[0-7])px\]|8|9|10)\b/);
  assert.match(hub, /data-ke=\{`account-hub-value-\$\{id\}`\}/);
  assert.match(account, /walletPreview/);
  assert.match(account, /languageMeta\(locale as Locale\)\.native/);
});

test("laptop: card left, groups right, 1080px max; tablet and phone: one list", () => {
  assert.match(hub, /max-w-\[680px\][^"]*lg:max-w-\[1080px\]/);
  assert.match(hub, /lg:grid-cols-\[330px_minmax\(0,1fr\)\]/);
  assert.match(hub, /lg:col-start-2/);
  // Sign out and Delete account come after the list on phone and tablet, inside the card column on laptop.
  assert.match(hub, /data-ke="account-session-actions"\s+className="order-3/);
  assert.match(hub, /<nav\s+data-ke="account-sections"[^>]*className="order-2/);
  assert.match(hub, /data-ke="account-hub-card"[^>]*\s+className="order-1/);
});

test("Delete account is last on the hub and in every role menu", () => {
  const actions = hub.slice(hub.indexOf('data-ke="account-session-actions"'));
  assert.ok(actions.indexOf("account-sign-out") < actions.indexOf('data-ke="account-section-delete"'));
  assert.match(hub, /text-danger/);
  for (const desk of ["parent", "daycare", "admin", "support"]) {
    const list = DESK_GROUPS[desk];
    const last = list.at(-1);
    assert.equal(last.itemIds.at(-1), "delete", `${desk} menu ends with Delete account`);
    const hits = list.flatMap((g) => g.itemIds).filter((id) => id === "delete");
    assert.equal(hits.length, 1, `${desk} lists Delete account once`);
  }
  assert.match(src("src/components/nav-drawer.tsx"), /danger \? "text-sm font-normal text-danger/);
});

test("other roles keep the account list, with Delete account last", () => {
  const list = account.slice(account.indexOf("const sections = ["), account.indexOf("].filter((item) => {"));
  const ids = [...list.matchAll(/id: "([a-z-]+)" as const/g)].map((m) => m[1]);
  assert.equal(ids.at(-1), "delete");
  assert.match(account, /const parentHub = isParentRole && Boolean\(user\)/);
  assert.match(account, /\{parentHub \? \(/);
  assert.match(account, /data-ke="account-sections" aria-label=\{t\("menuAccountSettings"\)\}/);
});

test("hub copy exists in English and French, in Canada wording", () => {
  const keys = [...hub.matchAll(/t\("(accountHub[A-Za-z]+)"\)/g)].map((m) => m[1]);
  const fromAccount = [...account.matchAll(/t\("(accountHub[A-Za-z]+)"\)/g)].map((m) => m[1]);
  assert.ok(keys.length >= 10);
  for (const key of new Set([...keys, ...fromAccount])) {
    assert.match(en, new RegExp(`\\b${key}: "`), `${key} in EN`);
    assert.match(fr, new RegExp(`\\b${key}: "`), `${key} in FR`);
  }
  const frView = fr.match(/accountHubViewProfile: "([^"]+)"/)[1];
  assert.equal(frView, "Voir le profil");
  const hubCopy = [...en.matchAll(/accountHub[A-Za-z]+: "([^"]+)"/g)].map((m) => m[1]).join(" ");
  assert.doesNotMatch(hubCopy, /\b(state|zip|US\$|USD)\b/i);
});

test("Appearance sits under Language, and the page is titled for the parent", () => {
  assert.match(account, /profileRoleId\(chrome\.role, desk\) === "parent" \? t\("accountHubLanguage"\)/);
  assert.match(account, /profileRoleId\(chrome\.role, desk\) === "parent" \? t\("accountHubNotifications"\)/);
});
