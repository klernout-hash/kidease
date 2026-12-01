/**
 * No personal data in analytics or error reports: names, emails, phone numbers,
 * child data, and message text never reach PostHog capture() or a Sentry event.
 */
import assert from "node:assert/strict";
import { test } from "node:test";
import {
  capturePostHogEvent,
  flushQueuedPostHogEvents,
  posthogInitOptions,
  resetPostHogClientForTests,
  sanitizePostHogProperties,
} from "../src/lib/posthog.ts";
import { scrubSentryEvent, scrubPiiString } from "../src/lib/sentry-shared.ts";
import { sanitizeProductProperties } from "../src/lib/product-events.ts";
import { mailStubLogArgs, maskEmail } from "../src/lib/log-redact.ts";

const SECRETS = [
  "ada.parent@example.com",
  "ada.parent%40example.com",
  "204-555-0187",
  "(204) 555 0187",
  "2045550187",
  "Ada Lovelace",
  "Leo Lovelace",
  "peanut allergy",
  "Can Leo start Monday",
  "123 Maple Street",
  "R3C 4T3",
  "2021-04-05",
];

const FORBIDDEN_PROPS = {
  email: "ada.parent@example.com",
  phone: "204-555-0187",
  name: "Ada Lovelace",
  child_name: "Leo Lovelace",
  childName: "Leo Lovelace",
  parent_name: "Ada Lovelace",
  first_name: "Ada Lovelace",
  message: "Can Leo start Monday",
  body: "Can Leo start Monday",
  text: "Can Leo start Monday",
  message_body: "Can Leo start Monday",
  note: "Can Leo start Monday",
  parent_note: "Can Leo start Monday",
  address: "123 Maple Street",
  postal_code: "R3C 4T3",
  birthdate: "2021-04-05",
  allergies: "peanut allergy",
  medical_notes: "peanut allergy",
  doctor_phone: "2045550187",
  emergency_name: "Ada Lovelace",
};

const SAFE_PROPS = {
  step: "viewed",
  source: "listing",
  intent: "tour",
  count: 3,
  daycare_id: "mb-1028",
  path: "/daycare/sunny-days",
};

function installSession() {
  const store = new Map();
  globalThis.sessionStorage = {
    getItem: (key) => (store.has(key) ? store.get(key) : null),
    setItem: (key, value) => store.set(key, String(value)),
    removeItem: (key) => store.delete(key),
  };
  return () => {
    delete globalThis.sessionStorage;
  };
}

function assertClean(payload, label) {
  const text = JSON.stringify(payload);
  for (const secret of SECRETS) {
    assert.equal(text.includes(secret), false, `${label} leaked ${secret}`);
  }
}

test("forbidden keys and personal values never reach PostHog capture()", () => {
  const restore = installSession();
  resetPostHogClientForTests();
  try {
    capturePostHogEvent("listing_request_submitted", { ...SAFE_PROPS, ...FORBIDDEN_PROPS });
    capturePostHogEvent("search_filters_applied", {
      ...SAFE_PROPS,
      where: "call 204-555-0187 or ada.parent@example.com",
      $current_url: "https://www.kidease.ca/login?email=ada.parent%40example.com",
      meta: { email: "ada.parent@example.com", nested: { child_name: "Leo Lovelace", body: "Can Leo start Monday" } },
      list: [{ phone: "(204) 555 0187" }, "2045550187"],
      sealed: "km1:AAAAAAAAAAAAAAAAAAAAAAAAAAAA",
    });
    const sent = [];
    flushQueuedPostHogEvents({ capture: (event, properties) => sent.push({ event, properties }) });
    assert.equal(sent.length, 2);
    for (const { event, properties } of sent) {
      assertClean(properties, event);
      for (const key of Object.keys(FORBIDDEN_PROPS)) {
        assert.ok(!(key in properties) || properties[key] === "[Filtered]", `${event}.${key} reached capture()`);
      }
      for (const [key, value] of Object.entries(SAFE_PROPS)) {
        assert.equal(properties[key], value, `${event}.${key} is kept`);
      }
    }
    assert.equal(sent[1].properties.sealed.includes("km1:"), false);
  } finally {
    resetPostHogClientForTests();
    restore();
  }
});

test("the PostHog sanitize_properties hook applies the same rules to every event", () => {
  const options = posthogInitOptions({});
  assert.equal(options.sanitize_properties, sanitizePostHogProperties);
  assert.equal(options.autocapture, false);
  const cleaned = options.sanitize_properties(
    {
      token: "phc_project_key",
      distinct_id: "user_123",
      $os_name: "iOS",
      $current_url: "https://www.kidease.ca/inbox?q=Leo%20Lovelace&email=ada.parent@example.com",
      email: "ada.parent@example.com",
      ...SAFE_PROPS,
    },
    "$pageview",
  );
  assert.equal(cleaned.token, "phc_project_key", "PostHog's project token is untouched");
  assert.equal(cleaned.distinct_id, "user_123");
  assert.equal(cleaned.$os_name, "iOS");
  assert.equal(JSON.stringify(cleaned).includes("ada.parent@example.com"), false);
  assert.equal("email" in cleaned, false);
});

test("server product events are allowlisted and drop personal values", () => {
  const clean = sanitizeProductProperties("search_performed", {
    surface: "search",
    source: "ada.parent@example.com",
    email: "ada.parent@example.com",
    child_name: "Leo Lovelace",
  });
  assertClean(clean ?? {}, "product event");
});

test("Sentry events carry no names, emails, phone numbers, child data, or message text", () => {
  const event = scrubSentryEvent({
    message: "Send failed for ada.parent@example.com at 204-555-0187",
    request: {
      url: "https://www.kidease.ca/inbox/c1?email=ada.parent%40example.com&q=Leo",
      cookies: { session: "x" },
      headers: { cookie: "x", authorization: "Bearer y" },
      data: { body: "Can Leo start Monday" },
      query_string: "email=ada.parent@example.com",
    },
    user: { id: "user_123", email: "ada.parent@example.com", name: "Ada Lovelace", ip_address: "1.2.3.4" },
    extra: {
      child_name: "Leo Lovelace",
      parent_name: "Ada Lovelace",
      message_body: "Can Leo start Monday",
      body: "Can Leo start Monday",
      address: "123 Maple Street",
      birthdate: "2021-04-05",
      phone: "2045550187",
      detail: "call (204) 555 0187",
    },
    contexts: { os: { name: "iOS" } },
    breadcrumbs: [{ message: "typed ada.parent@example.com", data: { note: "peanut allergy", url: "/inbox?phone=2045550187" } }],
    exception: { values: [{ type: "Error", value: "no account for ada.parent@example.com (204) 555 0187" }] },
  });
  assertClean(event, "sentry event");
  assert.deepEqual(event.user, { id: "user_123" });
  assert.equal(event.contexts.os.name, "iOS", "device context stays useful");
  assert.equal(event.request.url, "https://www.kidease.ca/inbox/c1");
  assert.equal(scrubPiiString("Leo is at 204.555.0187"), "Leo is at [phone]");
});

test("mail stubs on Vercel never log the recipient, subject, or body", () => {
  const input = { to: "ada.parent@example.com", subject: "Leo Lovelace starts Monday", text: "Can Leo start Monday", replyTo: "kyle@kidease.ca" };
  for (const VERCEL_ENV of ["production", "preview"]) {
    const args = mailStubLogArgs(input, { VERCEL_ENV });
    assertClean(args, VERCEL_ENV);
    assert.equal(JSON.stringify(args).includes("Leo Lovelace starts Monday"), false);
    assert.equal(JSON.stringify(args).includes("kyle@kidease.ca"), false);
  }
  assert.equal(maskEmail("ada.parent@example.com"), "***@example.com");
  assert.deepEqual(mailStubLogArgs(input, {}).slice(0, 2), ["ada.parent@example.com", "Leo Lovelace starts Monday"]);
});
