import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { photoPrintsEnabled, photoStoreEnabled } from "../src/lib/features.ts";
import { MANAGER_GRANTS } from "../src/lib/staff-permissions.ts";
import { holdPhotoPrintOrder, photoPrintCallback } from "../src/lib/photo-store-prints.ts";
import {
  buildPhotoCheckoutRequest,
  claimPhotoOrderEvent,
  createPhotoCheckout,
  grantPhotoSalesConsent,
  photoItemEligible,
  photoRevenueEntry,
  photoStorePresentation,
  photoStoreStaffAccess,
  photoStoreVisible,
  planPhotoRevocation,
  revokePhotoSalesConsent,
} from "../src/lib/photo-store.ts";

const guards = { featurePhotoStore: true, subscriptionsEnabled: true, showPayCtas: true, nativeShell: false };
const tags = [{ bookingId: "b1", childId: "c1" }, { bookingId: "b2", childId: "c2" }];
const item = { id: "photo", centreId: "centre", status: "approved", tags };
const bookings = tags.map((tag, i) => ({
  ...tag, centreId: "centre", parentId: `p${i + 1}`, status: i === 0 ? "accepted" : "active",
}));
const grant = (tag, grantedAt = "2026-01-01") => ({ ...tag, grantedBy: "guardian", grantedAt });
const consents = tags.reduce((current, tag) => grantPhotoSalesConsent(current, grant(tag)), []);
const fakeTax = (perMillion) => ({ labelEn: "Fake fixture tax", labelFr: "Taxe fictive", perMillion });
const taxConfig = {
  status: "placeholder - Kyle to confirm",
  rates: { MB: [fakeTax(1000), fakeTax(2000)], ON: [fakeTax(3000)], QC: [fakeTax(4000), fakeTax(5000)] },
};
const checkout = {
  role: "enrolled", guards, parentId: "p1", centreId: "centre", bookings, consents,
  lines: [{ item, product: "digital", quantity: 2, unitCents: 500 }],
  featurePhotoPrints: false, orderId: "order-123", province: "MB", taxConfig,
};

test("the 16 guard combinations gate presentation and checkout for every role", () => {
  const expectedRoles = {
    guest: 404, unenrolled: 404, government: 404, enrolled: 200, staff: 403, manager: 403, owner: 403, admin: 403,
  };
  for (let bits = 0; bits < 16; bits++) {
    const state = Object.fromEntries(Object.keys(guards).map((key, i) => [key, Boolean(bits & (1 << i))]));
    assert.equal(photoStoreVisible(state), bits === 7);
    for (const locale of ["en", "fr"]) {
      const output = photoStorePresentation(state, locale);
      assert.equal(output !== null, bits === 7);
      if (state.nativeShell) assert.doesNotMatch(JSON.stringify(output), /\$|\bBuy\b|\bAcheter\b/i);
    }
    for (const [role, status] of Object.entries(expectedRoles)) {
      const result = createPhotoCheckout({ ...checkout, guards: state, role });
      assert.equal(result.status, bits !== 7 && status === 200 ? 403 : status, `${role}, guards ${bits}`);
      if (state.nativeShell) assert.doesNotMatch(JSON.stringify(result), /\$|\bBuy\b|\bAcheter\b|Cents|cad/i);
    }
  }
});

test("sales consent applies to all tags and is rechecked when the cart is paid", () => {
  for (const parent of ["p1", "p2"]) {
    assert.equal(photoItemEligible(item, parent, bookings, consents), true);
    assert.equal(photoItemEligible(item, parent, bookings, consents.slice(0, 1)), false);
  }
  assert.equal(photoItemEligible(item, "other", bookings, consents), false);
  for (const status of ["pending", "withdrawn"]) {
    assert.equal(photoItemEligible({ ...item, status }, "p1", bookings, consents), false);
  }
  assert.equal(photoItemEligible({ ...item, tags: [] }, "p1", bookings, consents), false);
  for (const mismatch of [{ centreId: "elsewhere" }, { status: "cancelled" }, { bookingId: "other" }, { childId: "other" }]) {
    assert.equal(photoItemEligible(item, "p1", [{ ...bookings[0], ...mismatch }], consents), false);
  }
  assert.equal(createPhotoCheckout(checkout).status, 200);
  const revoked = revokePhotoSalesConsent(consents, tags[1], "2026-01-02");
  assert.equal(consents[1].revokedAt, null);
  assert.equal(revokePhotoSalesConsent(revoked, tags[1], "2026-01-03")[1].revokedAt, "2026-01-02");
  assert.equal(createPhotoCheckout({ ...checkout, consents: revoked }).status, 403);
  const regranted = grantPhotoSalesConsent(revoked, grant(tags[1], "2026-01-03"));
  assert.equal(regranted.length, 3);
  assert.equal(grantPhotoSalesConsent(regranted, grant(tags[1])), regranted);
  assert.equal(createPhotoCheckout({ ...checkout, consents: regranted }).status, 200);
});

test("revocation withdraws the item, records admin actions and retains paid downloads", () => {
  const line = (id, product, status, itemId = item.id) => ({ id, orderId: "order", itemId, product, status });
  assert.deepEqual(planPhotoRevocation(tags[1], [item, { ...item, id: "other", tags: [tags[0]] }], [
    line("queued", "print", "pending"), line("paid", "print", "paid"),
    line("shipped", "print", "shipped"), line("cancelled", "print", "cancelled"),
    line("download", "digital", "paid"), line("unpaid", "digital", "pending"),
    line("unrelated", "print", "paid", "other"),
  ]), {
    withdrawnItemIds: ["photo"],
    adminActions: ["queued", "paid"].map((lineId) => ({
      orderId: "order", lineId, action: "cancel + refund", executed: false,
    })),
    retainedDownloadLineIds: ["download"],
  });
});

test("checkout uses CAD and only an order id in metadata, with fake province tax lines", () => {
  for (const [province, expected] of Object.entries({ MB: [1, 2], ON: [3], QC: [4, 5] })) {
    const result = createPhotoCheckout({ ...checkout, province, childName: "Private child name" });
    assert.equal(result.status, 200);
    const { metadata, currency, taxLines, subtotalCents, taxCents, totalCents } = result.request;
    assert.equal(currency, "cad");
    assert.deepEqual(metadata, { orderId: "order-123" });
    assert.doesNotMatch(JSON.stringify(metadata), /child|name|c1|c2/i);
    assert.equal(subtotalCents, 1000);
    assert.deepEqual(taxLines.map((line) => line.amountCents), expected);
    assert.equal(taxCents, expected.reduce((total, amount) => total + amount, 0));
    assert.equal(totalCents, subtotalCents + taxCents);
  }
  assert.equal(buildPhotoCheckoutRequest("order", 1000, "NU", taxConfig), null);
  assert.equal(buildPhotoCheckoutRequest("order", -1, "MB", taxConfig), null);
  assert.equal(createPhotoCheckout({ ...checkout, lines: [] }).status, 403);
  assert.equal(createPhotoCheckout({ ...checkout, lines: [{ ...checkout.lines[0], quantity: 0 }] }).status, 400);
});

test("prints require their own flag and the held adapter and callback send no order", () => {
  const print = { ...checkout, lines: [{ ...checkout.lines[0], product: "print" }] };
  assert.equal(createPhotoCheckout(print).status, 403);
  assert.equal(createPhotoCheckout({ ...print, featurePhotoPrints: true }).status, 200);
  assert.deepEqual(holdPhotoPrintOrder({ orderId: "order" }), { sent: false, reason: "held" });
  const token = "fixture-only";
  const order = { callbackTokenHash: createHash("sha256").update(token).digest("hex") };
  assert.deepEqual(photoPrintCallback(null, token, "shipped"), { status: 404 });
  assert.deepEqual(photoPrintCallback(order, null, "shipped"), { status: 401 });
  assert.deepEqual(photoPrintCallback(order, "wrong", "shipped"), { status: 401 });
  assert.deepEqual(photoPrintCallback({ callbackTokenHash: "bad" }, token, "shipped"), { status: 401 });
  assert.deepEqual(photoPrintCallback(order, token, "unknown"), { status: 400 });
  assert.deepEqual(photoPrintCallback(order, token, "shipped"), { status: 200, update: { shippingStatus: "shipped" } });
});

test("duplicate event delivery produces one order and a failed attempt can be retried", () => {
  const original = new Set();
  const beforeSave = claimPhotoOrderEvent(original, "evt_1");
  assert.equal(original.size, 0);
  assert.equal(claimPhotoOrderEvent(original, "evt_1").claimed, true);
  let orders = Number(beforeSave.claimed);
  const duplicate = claimPhotoOrderEvent(beforeSave.claimedIds, " evt_1 ");
  orders += Number(duplicate.claimed);
  assert.equal(orders, 1);
  assert.equal(claimPhotoOrderEvent(duplicate.claimedIds, "evt_2").claimed, true);
  assert.equal(claimPhotoOrderEvent(duplicate.claimedIds, "").claimed, true);
});

test("staff never see money and managers need bills edit", () => {
  assert.deepEqual(photoStoreStaffAccess("staff", MANAGER_GRANTS), {
    canUpload: true, canApprove: false, canSeePrices: false, canSeeOrders: false, canSeeRevenue: false,
  });
  const manager = photoStoreStaffAccess("manager", { ...MANAGER_GRANTS, bills: "view" });
  assert.equal(manager.canApprove, true);
  assert.equal(manager.canSeePrices, false);
  assert.equal(manager.canSeeOrders, false);
  assert.equal(manager.canSeeRevenue, false);
  assert.equal(photoStoreStaffAccess("manager", MANAGER_GRANTS).canSeePrices, true);
  assert.equal(photoStoreStaffAccess("manager", { ...MANAGER_GRANTS, children: "view" }).canApprove, false);
  assert.equal(photoStoreStaffAccess("owner").canSeeRevenue, true);
});

test("revenue accrues using injected fee bps, with a bilingual Connect note when needed", () => {
  assert.deepEqual(photoRevenueEntry("order", 999, { platformFeeBps: 777, connectReady: false }), {
    orderId: "order", grossCents: 999, platformFeeCents: 78, centreShareCents: 921, status: "accrued",
    note: { en: "Connect payouts to receive", fr: "Connectez les versements pour recevoir" },
  });
  assert.equal(photoRevenueEntry("order", 999, { platformFeeBps: 777, connectReady: true }).note, null);
  assert.equal(photoRevenueEntry("order", 999, { platformFeeBps: 10001, connectReady: false }), null);
});

test("photo flags default off and core has no mailer, SMS, push, network or Stripe integration", (t) => {
  for (const [read, key] of [[photoStoreEnabled, "FEATURE_PHOTO_STORE"], [photoPrintsEnabled, "FEATURE_PHOTO_PRINTS"]]) {
    assert.equal(read({}), false);
    assert.equal(read({ [key]: "1" }), true);
  }
  const network = t.mock.method(globalThis, "fetch", () => { throw new Error("Unexpected network request"); });
  assert.equal(createPhotoCheckout(checkout).status, 200);
  assert.equal(holdPhotoPrintOrder({ orderId: checkout.orderId }).sent, false);
  assert.equal(network.mock.callCount(), 0);
  for (const file of ["photo-store.ts", "photo-store-prints.ts"]) {
    const source = readFileSync(new URL(`../src/lib/${file}`, import.meta.url), "utf8");
    assert.doesNotMatch(source, /\b(?:fetch|XMLHttpRequest|WebSocket|sendMail|sendSms|sendPush|stripe|mailer|twilio|resend)\b|node:(?:https?|net)|\/server\//i);
  }
});
