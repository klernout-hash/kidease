import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { test } from "node:test";
import {
  MFA_ALL_DESKS_FLAG,
  deskSecondFactorMissing,
  isCentreDeskPath,
  isDeskPerson,
  mfaAllDesksEnabled,
} from "../src/lib/desk-mfa.ts";

const root = new URL("..", import.meta.url).pathname;
const read = (path) => readFileSync(join(root, path), "utf8");

test("FEATURE_MFA_ALL_DESKS defaults off and is documented", () => {
  assert.equal(MFA_ALL_DESKS_FLAG, "FEATURE_MFA_ALL_DESKS");
  assert.equal(mfaAllDesksEnabled({}), false);
  assert.equal(mfaAllDesksEnabled({ FEATURE_MFA_ALL_DESKS: "0" }), false);
  assert.equal(mfaAllDesksEnabled({ FEATURE_MFA_ALL_DESKS: "1" }), true);
  assert.match(read(".env.example"), /^FEATURE_MFA_ALL_DESKS=0$/m);
  assert.doesNotMatch(read(".env.example"), /^FEATURE_MFA_ALL_DESKS=1$/m);
  assert.match(read("docs/flags.md"), /FEATURE_MFA_ALL_DESKS/);
  assert.doesNotMatch(read("vercel.json"), /FEATURE_MFA_ALL_DESKS/);
});

test("owner, staff and admin need the second factor only when the flag is on", () => {
  const owner = isDeskPerson({ ownsCentre: true, activeMember: false, admin: false });
  const staff = isDeskPerson({ ownsCentre: false, activeMember: true, admin: false });
  const admin = isDeskPerson({ ownsCentre: false, activeMember: false, admin: true });
  const parent = isDeskPerson({ ownsCentre: false, activeMember: false, admin: false });
  assert.deepEqual([owner, staff, admin, parent], [true, true, true, false]);
  for (const deskPerson of [owner, staff, admin]) {
    assert.equal(deskSecondFactorMissing({ flagOn: true, deskPerson, verified: false }), true);
    assert.equal(deskSecondFactorMissing({ flagOn: true, deskPerson, verified: true }), false);
    assert.equal(deskSecondFactorMissing({ flagOn: false, deskPerson, verified: false }), false);
  }
  assert.equal(deskSecondFactorMissing({ flagOn: true, deskPerson: parent, verified: false }), false);
  assert.equal(isCentreDeskPath("/provider?desk=requests"), true);
  assert.equal(isCentreDeskPath("/fr/provider"), true);
  assert.equal(isCentreDeskPath("/parent"), false);
});

test("the server enforces it in authMiddleware, not only in the UI", () => {
  const middleware = read("src/lib/auth/middleware.ts");
  const auth = middleware.slice(middleware.indexOf("export const authMiddleware"), middleware.indexOf("export const secondFactorMiddleware"));
  assert.match(auth, /enforceDeskSecondFactor\(userId\)/);
  // The email-code step itself must stay reachable without the code.
  const second = middleware.slice(middleware.indexOf("export const secondFactorMiddleware"));
  assert.doesNotMatch(second, /enforceDeskSecondFactor/);
  const server = read("src/lib/server/desk-mfa.server.ts");
  assert.match(server, /if \(!mfaAllDesksEnabled\(\)\) return;/);
  assert.match(server, /provider_daycares/);
  assert.match(server, /centre_members/);
  assert.match(server, /resolveAdminAccess/);
  assert.match(server, /isCurrentUserTwoFactorVerified/);
  assert.match(read("src/lib/server/two-factor.ts"), /required/);
  assert.match(read("src/routes/verify-2fa.tsx"), /staffTwoFactorRequired\(dest\) \|\| deskRequired/);
  assert.match(read("src/lib/auth/gates.tsx"), /isCentreDeskPath\(gateNext\)/);
});
