import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { isIP } from "node:net";
import { dirname, join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import { VISITOR_ADDRESS_HEADER, visitorAddress, visitorAddressLiteral } from "../src/lib/server/visitor-address.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");
const h = (init) => new Headers(init);

test("Cf-Connecting-Ip counts only when the request came through a Cloudflare edge", () => {
  // Through Cloudflare (the platform saw a Cloudflare edge address): the visitor's own address.
  const viaCloudflare = h({ "cf-connecting-ip": "203.0.113.7", "x-real-ip": "172.64.1.1", "x-vercel-forwarded-for": "172.64.1.1" });
  assert.equal(visitorAddressLiteral(viaCloudflare), "203.0.113.7");
  // Straight to the origin with a made-up header: the address the platform saw, whatever the header says.
  for (let n = 1; n <= 5; n += 1) {
    const direct = h({ "cf-connecting-ip": `203.0.113.${n}`, "x-real-ip": "198.51.100.10", "x-vercel-forwarded-for": "198.51.100.10", "x-forwarded-for": "198.51.100.10" });
    assert.equal(visitorAddressLiteral(direct), "198.51.100.10");
  }
});

test("the literal is always one valid IP address, or empty when nothing is known", () => {
  const v6 = h({ "x-real-ip": "2001:db8:1:2:3:4:5:6" });
  assert.equal(visitorAddress(v6), "2001:db8:1:2::/64");
  assert.equal(visitorAddressLiteral(v6), "2001:db8:1:2::");
  assert.equal(isIP(visitorAddressLiteral(v6)), 6);
  // Two devices in one /64 are one visitor.
  assert.equal(visitorAddressLiteral(h({ "x-real-ip": "2001:db8:1:2:ffff::1" })), "2001:db8:1:2::");
  assert.equal(isIP(visitorAddressLiteral(h({ "x-real-ip": "198.51.100.10" }))), 4);
  // No proxy in front (local runs): no address, so no header is set and nothing changes there.
  assert.equal(visitorAddressLiteral(h({})), "");
  assert.equal(visitorAddressLiteral(h({ "x-real-ip": "not-an-ip" })), "");
});

test("the auth handler takes its address from this helper and nothing a caller sends", () => {
  const server = src("src/lib/auth/server.ts");
  assert.match(server, /ipAddressHeaders: \[VISITOR_ADDRESS_HEADER\]/);
  assert.doesNotMatch(server, /ipAddressHeaders: \[[^\]]*cf-connecting-ip/);
  // The caller's copy of the private header is replaced or removed on every request.
  assert.match(server, /if \(address\) headers\.set\(VISITOR_ADDRESS_HEADER, address\);\s*\n\s*else headers\.delete\(VISITOR_ADDRESS_HEADER\);/);
  assert.match(server, /auth\.handler = \(request: Request\) => handleAuthRequest\(withVisitorAddress\(request\)\);/);
  // The request is rebuilt from its parts; `new Request(request, …)` throws on the framework's request object.
  assert.doesNotMatch(server, /new Request\(request, \{ headers \}\)/);
  assert.match(server, /if \(!address && !headers\.has\(VISITOR_ADDRESS_HEADER\)\) return request;/);
  assert.equal(VISITOR_ADDRESS_HEADER, "x-kidease-visitor-address");
  // Passkey challenges are bound to the same trusted address.
  const passkeys = src("src/lib/auth/passkey-plugin.ts");
  assert.doesNotMatch(passkeys, /clientIpFromHeaders/);
  assert.equal((passkeys.match(/visitorAddress\(requestHeaders\(ctx\)\)/g) || []).length, 5);
});
