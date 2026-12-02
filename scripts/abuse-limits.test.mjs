import assert from "node:assert/strict";
import { test } from "node:test";
import { ABUSE_LIMITS, exemptAddress, limitKey, limitSubject } from "../src/lib/abuse-limits.ts";

test("guests are counted by visitor and email, accounts by account, local and CI never", () => {
  assert.deepEqual(limitSubject({ userId: "u1", address: "203.0.113.9" }), ["u:u1"]);
  assert.deepEqual(limitSubject({ userId: null, address: "203.0.113.9", email: "A@Example.com" }), ["ip:203.0.113.9", "e:a@example.com"]);
  for (const local of ["127.0.0.1", "::1", "::ffff:127.0.0.1", "0:0:0:0::/64", "unknown", "", null]) {
    assert.equal(exemptAddress(local), true, String(local));
  }
  assert.equal(exemptAddress("2001:db8:1:2::/64"), false);
  assert.equal(exemptAddress("203.0.113.9"), false);
  assert.ok(limitKey("message_send", "u:u1", ABUSE_LIMITS.message_send[0]).length <= 180);
  for (const rules of Object.values(ABUSE_LIMITS)) for (const rule of rules) assert.ok(rule.max >= 6 && rule.windowMs >= 60_000);
});


test("each repeatable action calls the cap on the server", async () => {
  const { readFileSync } = await import("node:fs");
  const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), "utf8");
  const expect = {
    "src/lib/server/inbox.ts": /assertActionAllowed\("message_send"/,
    "src/lib/server/tours.ts": /assertActionAllowed\("tour_request"/,
    "src/lib/server/tour-calendar.ts": /assertActionAllowed\(signedIn \? "tour_request" : "guest_contact"/,
    "src/lib/server/lead-requests.ts": /assertActionAllowed\(signedIn \? "lead_request" : "guest_contact"/,
    "src/lib/server/multi-apply.ts": /assertActionAllowed\("spot_request"/,
    "src/lib/server/family.ts": /assertActionAllowed\("spot_request"/,
  };
  for (const [file, pattern] of Object.entries(expect)) assert.match(read(file), pattern, file);
  const server = read("src/lib/server/abuse-limit.ts");
  assert.match(server, /if \(exemptAddress\(address\)\) return;/);
  assert.match(server, /takeDurableLimit/);
  assert.match(read("src/lib/copy-fr.ts"), /actionRateLimited:/);
});
