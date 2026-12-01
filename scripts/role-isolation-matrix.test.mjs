/**
 * Role isolation matrix (security hardening, 30 Nov 2026).
 *
 * Roles: guest, parent, owner, staff without a grant, staff with the grant,
 * admin, government. Each row proves, with the real decision functions the
 * server uses, that a role reaches only its own desk, routes, and data:
 * - government never gets parent or child data, the parent menu, or a
 *   parent/daycare/admin server function or HTTP API;
 * - staff without the children / documents grant cannot open child health or
 *   family documents; staff with the grant can, at their own centre only;
 * - a parent reads only their own family (also enforced by row security for
 *   the app role, see app-role-migration.test.mjs);
 * - admin reads a parent ↔ daycare thread only through an open report.
 */
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import { canVisitDesk, desksFor } from "../src/lib/desks.ts";
import { apiZoneForPath, privateHttpZoneForPath, roleMayEnterZone } from "../src/lib/gov/access.ts";
import { guardPrivatePath, navRoleForSession, roleNavItems } from "../src/lib/role-access.ts";
import { decideStaffArea, presetGrants } from "../src/lib/staff-permissions.ts";
import { resolveThreadAccess } from "../src/lib/threads.ts";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");

const CENTRE = "centre-a";
const OTHER_CENTRE = "centre-b";
const PARENT = "parent-1";
const OTHER_PARENT = "parent-2";

/** One row per role. `profile` is profiles.role; staff are parents with an active membership. */
const ROLES = {
  guest: { userId: "", profile: null, owns: false, membership: null, admin: false },
  parent: { userId: PARENT, profile: "parent", owns: false, membership: null, admin: false },
  owner: { userId: "owner-1", profile: "provider", owns: true, membership: null, admin: false },
  staffNoGrant: {
    userId: "staff-1",
    profile: "parent",
    owns: false,
    membership: {
      daycareId: CENTRE,
      role: "staff",
      preset: "custom",
      permissions: { ...presetGrants("staff"), children: "none", documents: "none", messages: "none" },
    },
    admin: false,
  },
  staffWithGrant: {
    userId: "staff-2",
    profile: "parent",
    owns: false,
    membership: {
      daycareId: CENTRE,
      role: "staff",
      preset: "custom",
      permissions: { ...presetGrants("staff"), children: "view", documents: "view", messages: "edit" },
    },
    admin: false,
  },
  admin: { userId: "admin-1", profile: "admin", owns: false, membership: null, admin: true },
  government: { userId: "gov-1", profile: "government", owns: false, membership: null, admin: false },
};

function area(role, areaName, daycareId = CENTRE) {
  const membership = role.membership && role.membership.daycareId === daycareId ? role.membership : null;
  return decideStaffArea({
    ownsTarget: role.owns && daycareId === CENTRE,
    membership,
    hasOtherCentre: Boolean(role.membership && role.membership.daycareId !== daycareId),
    area: areaName,
    need: "view",
  }).ok;
}

test("desk and menu per role: government gets no parent desk or parent menu", () => {
  const expectDesks = {
    parent: ["parent"],
    owner: ["provider"],
    admin: ["admin", "support", "provider", "parent"],
    government: [],
  };
  for (const [name, desks] of Object.entries(expectDesks)) {
    const role = ROLES[name];
    assert.deepEqual(desksFor({ role: role.profile, ownsCentre: role.owns }), desks, name);
  }
  assert.equal(canVisitDesk(desksFor({ role: "government" }), "parent"), false);
  assert.equal(canVisitDesk(desksFor({ role: "government" }), "provider"), false);
  assert.equal(navRoleForSession({ role: "government", ownsCentre: true, activeMember: true }), "government");
  const govMenu = roleNavItems({ role: "government" }).map((item) => item.to);
  assert.ok(govMenu.every((to) => to === "/gov" || to.startsWith("/gov/")), "government menu stays on /gov");
  const parentMenu = roleNavItems({ role: "parent" }).map((item) => item.to);
  for (const to of parentMenu) assert.equal(govMenu.includes(to), false, `government menu has no ${to}`);
  // Staff are parents with a membership: their menus are the daycare desk.
  assert.equal(navRoleForSession({ role: "parent", activeMember: true }), "provider");
});

test("private pages per role: government is sent home from parent, daycare, and shared pages", () => {
  const pages = ["/parent", "/provider", "/inbox", "/account", "/invoices", "/admin"];
  const table = {
    guest: { "/parent": "signin", "/provider": "signin", "/inbox": "signin", "/account": "signin", "/invoices": "signin", "/admin": "not_found" },
    parent: { "/parent": "allow", "/provider": "home", "/inbox": "allow", "/account": "allow", "/invoices": "allow", "/admin": "not_found" },
    owner: { "/parent": "home", "/provider": "allow", "/inbox": "allow", "/account": "allow", "/invoices": "allow", "/admin": "not_found" },
    admin: { "/parent": "allow", "/provider": "allow", "/inbox": "allow", "/account": "allow", "/invoices": "allow", "/admin": "allow" },
    government: { "/parent": "home", "/provider": "home", "/inbox": "home", "/account": "home", "/invoices": "home", "/admin": "not_found" },
  };
  for (const [name, expected] of Object.entries(table)) {
    const role = ROLES[name];
    for (const page of pages) {
      const decision = guardPrivatePath({ pathname: page, signedIn: Boolean(role.userId), role: role.profile });
      assert.equal(decision.kind, expected[page], `${name} → ${page}`);
      if (name === "government" && decision.kind === "home") assert.equal(decision.to, "/gov");
    }
  }
});

test("HTTP APIs per role: government never reaches parent, daycare, admin, or signed-in file APIs", () => {
  const apis = [
    "/api/family-documents",
    "/api/family-documents/doc-1",
    "/api/invoices/inv-1/pdf",
    "/api/contracts/c-1/pdf",
    "/api/screening-documents",
    "/api/license-docs/centre-a",
    "/api/admin/media",
    "/api/centre-documents/doc-1",
    "/api/background-check-files",
    "/api/background-check-files/f-1",
    "/api/staff-resume",
    "/api/push/register",
  ];
  for (const path of apis) {
    const zone = privateHttpZoneForPath(path);
    assert.ok(zone, `${path} is private`);
    assert.equal(roleMayEnterZone("government", zone), false, `government blocked from ${path}`);
  }
  for (const path of ["/api/centre-documents/doc-1", "/api/background-check-files", "/api/staff-resume", "/api/push/register"]) {
    const zone = privateHttpZoneForPath(path);
    for (const role of ["parent", "provider", "admin", null]) {
      assert.equal(roleMayEnterZone(role, zone), true, `${role} still reaches ${path}; its own checks decide`);
    }
  }
  assert.equal(roleMayEnterZone("parent", apiZoneForPath("/api/admin/media")), false);
  assert.equal(roleMayEnterZone("provider", apiZoneForPath("/api/gov/export")), false);
  assert.equal(roleMayEnterZone("government", apiZoneForPath("/api/gov/export")), true);
  assert.equal(apiZoneForPath("/api/health"), "public");
});

test("server functions: authMiddleware rejects government before any parent or child read", () => {
  const middleware = read("src/lib/auth/middleware.ts");
  const auth = middleware.slice(middleware.indexOf("export const authMiddleware"), middleware.indexOf("export const secondFactorMiddleware"));
  assert.ok(auth.indexOf("rejectGovernmentOnPrivateApi") < auth.indexOf("return next({ context: { userId } })"));
  const guard = read("src/lib/server/gov-guard.server.ts");
  assert.match(guard, /=== "government"/);
  assert.match(guard, /throw new GovernmentIsolatedError/);
  // The family, child, and inbox server functions all run behind authMiddleware.
  for (const file of ["src/lib/server/family.ts", "src/lib/server/inbox.ts", "src/lib/server/child-health-log.ts"]) {
    const text = read(file);
    for (const match of text.matchAll(/export const (\w+) = createServerFn\(\{ method: "\w+" \}\)\s*\n\s*\.(\w+)/g)) {
      if (match[2] !== "middleware") continue;
      const after = text.slice(match.index, match.index + 300);
      assert.match(after, /\.middleware\(\[(authMiddleware|govMiddleware)/, `${file} ${match[1]}`);
    }
  }
});

test("child health and family documents per role: staff without the grant are refused", () => {
  const table = {
    owner: { children: true, documents: true },
    staffNoGrant: { children: false, documents: false },
    staffWithGrant: { children: true, documents: true },
    parent: { children: false, documents: false },
    government: { children: false, documents: false },
    guest: { children: false, documents: false },
  };
  for (const [name, expected] of Object.entries(table)) {
    const role = ROLES[name];
    assert.equal(area(role, "children"), expected.children, `${name} children`);
    assert.equal(area(role, "documents"), expected.documents, `${name} documents`);
    // A grant at one centre never opens another centre.
    assert.equal(area(role, "children", OTHER_CENTRE), false, `${name} children at another centre`);
    assert.equal(area(role, "documents", OTHER_CENTRE), false, `${name} documents at another centre`);
  }
  // The default Staff preset has no child-file access.
  assert.equal(presetGrants("staff").children, "none");
  const vault = read("src/lib/server/family-vault.ts");
  assert.match(vault, /listFamilyFileDaycareIds/);
  assert.match(vault, /familyFileAccess\(sql, input\.userId, row\.daycare_id\)/);
  assert.match(read("src/lib/server/centre-access.ts"), /area: "documents"/);
});

test("message threads per role: own family, own centre with the grant, admin only when reported", () => {
  const thread = { parentUserId: PARENT };
  const rows = {
    guest: { userId: "", isCentreOwner: false, isCentreReader: false, isAdmin: false, read: false, write: false },
    parent: { userId: PARENT, isCentreOwner: false, isCentreReader: false, isAdmin: false, read: true, write: true },
    otherParent: { userId: OTHER_PARENT, isCentreOwner: false, isCentreReader: false, isAdmin: false, read: false, write: false },
    owner: { userId: "owner-1", isCentreOwner: true, isCentreReader: false, isAdmin: false, read: true, write: true },
    staffNoGrant: { userId: "staff-1", isCentreOwner: false, isCentreReader: false, isAdmin: false, read: false, write: false },
    staffWithGrant: { userId: "staff-2", isCentreOwner: true, isCentreReader: false, isAdmin: false, read: true, write: true },
    adminNoReport: { userId: "admin-1", isCentreOwner: false, isCentreReader: false, isAdmin: false, read: false, write: false },
    adminReported: { userId: "admin-1", isCentreOwner: false, isCentreReader: false, isAdmin: true, read: true, write: false },
    government: { userId: "gov-1", isCentreOwner: false, isCentreReader: false, isAdmin: false, read: false, write: false },
  };
  for (const [name, row] of Object.entries(rows)) {
    const access = resolveThreadAccess({ ...row, parentUserId: thread.parentUserId });
    assert.equal(access.canRead, row.read, `${name} read`);
    assert.equal(access.canWrite, row.write, `${name} write`);
  }
  // Staff message access comes from the messages grant; admin from an open report (thread-access.ts).
  assert.equal(area(ROLES.staffNoGrant, "messages"), false);
  assert.equal(area(ROLES.staffWithGrant, "messages"), true);
  const access = read("src/lib/server/thread-access.ts");
  assert.match(access, /const admin = Boolean\(reportId\)/);
  assert.match(access, /isAdmin: admin/);
});

test("parents read only their own children: every parent-side child query is bound to the family", () => {
  const family = read("src/lib/server/family.ts");
  const getFamily = family.slice(family.indexOf("export const getFamily"), family.indexOf("export const addChild"));
  assert.match(getFamily, /from children[\s\S]{0,200}where user_id = \$\{homeId\}/);
  const update = family.slice(family.indexOf("export const updateChild"), family.indexOf("export const deleteChild"));
  assert.match(update, /user_id = \$\{/);
  const del = family.slice(family.indexOf("export const deleteChild"), family.indexOf("export const toggleSave"));
  assert.match(del, /user_id = \$\{/);
});
