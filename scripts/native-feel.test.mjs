import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";
import vm from "node:vm";
import {
  detectUiPlatform,
  dynamicTypeScale,
  platformConventions,
  uiPlatform,
} from "../src/lib/ui-platform.ts";
import { canText, formatPhone, isEmailAddress, mailtoHref, parsePhone, smsHref, telHref } from "../src/lib/contact-links.ts";
import {
  deliveryState,
  groupMessages,
  inlinePhotoUrls,
  lastMineIndex,
  quoteForReply,
  replyDragDistance,
  splitReplyQuote,
  withReplyQuote,
} from "../src/lib/message-groups.ts";
import {
  apnsActionFields,
  fcmActionData,
  notificationActionCategory,
  notificationActionUrl,
  notificationButtons,
  webPushActionFields,
} from "../src/lib/notification-actions.ts";
import { daycareTextBody, fill, NATIVE_FEEL_COPY, NATIVE_FEEL_KEYS, nativeFeelCopy } from "../src/lib/native-feel-copy.ts";
import { fieldHints } from "../src/lib/field-hints.ts";
import { isRtl, SHIPPED_LOCALES } from "../src/lib/languages.ts";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const src = (rel) => readFileSync(join(root, rel), "utf8");

const IPHONE = "Mozilla/5.0 (iPhone; CPU iPhone OS 18_1 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Mobile/15E148 KidEaseNative";
const IPAD_DESKTOP = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.1 Safari/605.1.15";
const PIXEL = "Mozilla/5.0 (Linux; Android 15; Pixel 9) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Mobile Safari/537.36";
const WINDOWS = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36";

// ---------- platform detection ----------

test("platform: Capacitor bridge wins, then the user agent", () => {
  assert.equal(detectUiPlatform({ capacitorPlatform: "ios", userAgent: WINDOWS }), "ios");
  assert.equal(detectUiPlatform({ capacitorPlatform: "android", userAgent: IPHONE }), "android");
  assert.equal(detectUiPlatform({ capacitorPlatform: "web", userAgent: IPHONE }), "ios");
  assert.equal(detectUiPlatform({ userAgent: PIXEL }), "android");
  assert.equal(detectUiPlatform({ userAgent: WINDOWS }), "web");
  assert.equal(detectUiPlatform({}), "web");
});

test("platform: iPadOS desktop user agent counts as iOS only with touch", () => {
  assert.equal(detectUiPlatform({ userAgent: IPAD_DESKTOP, maxTouchPoints: 5 }), "ios");
  assert.equal(detectUiPlatform({ userAgent: IPAD_DESKTOP, maxTouchPoints: 0 }), "web");
});

test("platform: runtime read survives a throwing bridge and no window", () => {
  assert.equal(uiPlatform(undefined), "web");
  const throwing = { Capacitor: { getPlatform: () => { throw new Error("no bridge"); } }, navigator: { userAgent: PIXEL } };
  assert.equal(uiPlatform(throwing), "android");
});

test("platform: the boot script stamps the same answer as detectUiPlatform", () => {
  const code = src("public/ui-platform-boot.js");
  const cases = [
    { cap: "ios", ua: WINDOWS, touch: 0 },
    { cap: "android", ua: IPHONE, touch: 5 },
    { cap: "", ua: IPHONE, touch: 5 },
    { cap: "", ua: PIXEL, touch: 5 },
    { cap: "", ua: IPAD_DESKTOP, touch: 5 },
    { cap: "", ua: IPAD_DESKTOP, touch: 0 },
    { cap: "", ua: WINDOWS, touch: 0 },
  ];
  for (const c of cases) {
    const dataset = {};
    const sandbox = {
      window: { Capacitor: c.cap ? { getPlatform: () => c.cap } : undefined },
      navigator: { userAgent: c.ua, maxTouchPoints: c.touch },
      document: { documentElement: { dataset } },
    };
    vm.runInNewContext(code, sandbox);
    assert.equal(dataset.uiPlatform, detectUiPlatform({ capacitorPlatform: c.cap, userAgent: c.ua, maxTouchPoints: c.touch }), JSON.stringify(c));
  }
});

test("platform conventions: iMessage words on iOS, Google Messages words on Android", () => {
  assert.equal(platformConventions("ios").sentWord, "delivered");
  assert.equal(platformConventions("ios").readShowsTime, true);
  assert.equal(platformConventions("ios").backGesture, "edge-swipe");
  assert.equal(platformConventions("android").sentWord, "sent");
  assert.equal(platformConventions("android").readShowsTime, false);
  assert.equal(platformConventions("android").backGesture, "system-back");
  assert.equal(platformConventions("web").swipeToReply, false);
});

test("Dynamic Type: the default size changes nothing; bigger sizes scale and cap", () => {
  assert.equal(dynamicTypeScale(17), 1);
  assert.equal(dynamicTypeScale(17.3), 1);
  assert.equal(dynamicTypeScale(19), 1.1);
  assert.equal(dynamicTypeScale(23), 1.35);
  assert.equal(dynamicTypeScale(53), 1.5);
  assert.equal(dynamicTypeScale(15), 0.9);
  assert.equal(dynamicTypeScale(10), 0.85);
  assert.equal(dynamicTypeScale(NaN), 1);
  assert.equal(dynamicTypeScale(0), 1);
});

// ---------- tel / sms / mailto ----------

test("phone: Canadian formats all reach the same E.164 number", () => {
  for (const raw of ["(204) 555-0123", "204.555.0123", "204-555-0123", "+1 204 555 0123", "1-204-555-0123", "2045550123", " 204 555 0123 "]) {
    assert.equal(telHref(raw), "tel:+12045550123", raw);
  }
});

test("phone: extensions dial after a pause (ext., x, poste, #)", () => {
  assert.equal(telHref("204-555-0123 ext. 45"), "tel:+12045550123,45");
  assert.equal(telHref("204-555-0123 ext 45"), "tel:+12045550123,45");
  assert.equal(telHref("(204) 555-0123 x45"), "tel:+12045550123,45");
  assert.equal(telHref("204-555-0123x45"), "tel:+12045550123,45");
  assert.equal(telHref("514 555-0199, poste 2201"), "tel:+15145550199,2201");
  assert.equal(telHref("514 555-0199 #12"), "tel:+15145550199,12");
  assert.equal(parsePhone("204-555-0123 ext. 45")?.ext, "45");
});

test("phone: bad numbers give no link", () => {
  for (const raw of ["", null, undefined, "555-0123", "123-456-7890", "204-155-0123", "call us", "204-555-01234567"]) {
    assert.equal(telHref(raw), null, String(raw));
  }
});

test("phone: international numbers keep their + form", () => {
  assert.equal(telHref("+44 20 7946 0958"), "tel:+442079460958");
  assert.equal(formatPhone("+44 20 7946 0958"), "+442079460958");
});

test("text: no Text link for an extension or a toll-free number", () => {
  assert.equal(canText("204-555-0123"), true);
  assert.equal(canText("204-555-0123 ext. 4"), false);
  assert.equal(canText("1-800-555-0199"), false);
  assert.equal(canText("1 (888) 555-0199"), false);
  assert.equal(smsHref("1-800-555-0199"), null);
  assert.equal(smsHref("204-555-0123 x4"), null);
  assert.equal(smsHref(""), null);
});

test("text: iOS reads &body=, Android reads ?body=, the body is encoded", () => {
  const body = "Hi, I found Casa & Kids on KidEase.";
  assert.equal(smsHref("204-555-0123"), "sms:+12045550123");
  assert.equal(smsHref("204-555-0123", body, "ios"), `sms:+12045550123&body=${encodeURIComponent(body)}`);
  assert.equal(smsHref("204-555-0123", body, "android"), `sms:+12045550123?body=${encodeURIComponent(body)}`);
  assert.match(smsHref("204-555-0123", body, "android"), /Casa%20%26%20Kids/);
  assert.equal(smsHref("204-555-0123", "x".repeat(400), "web").length < 340, true);
});

test("email: mailto encodes spaces as %20 and rejects bad addresses", () => {
  assert.equal(mailtoHref("hello@kidease.ca"), "mailto:hello@kidease.ca");
  assert.equal(
    mailtoHref("hello@kidease.ca", { subject: "Tour at Casa", body: "Hi & thanks" }),
    "mailto:hello@kidease.ca?subject=Tour%20at%20Casa&body=Hi%20%26%20thanks",
  );
  for (const bad of ["", "nope", "a@b", "a b@kidease.ca", "<x>@kidease.ca", null]) {
    assert.equal(mailtoHref(bad), null, String(bad));
    assert.equal(isEmailAddress(bad), false);
  }
});

test("phone display: English and French (OQLF) styles", () => {
  assert.equal(formatPhone("2045550123"), "(204) 555-0123");
  assert.equal(formatPhone("2045550123", "fr"), "204 555-0123");
  assert.equal(formatPhone("204-555-0123 ext 45"), "(204) 555-0123 ext. 45");
  assert.equal(formatPhone("514-555-0199 poste 12", "fr"), "514 555-0199, poste 12");
  assert.equal(formatPhone("18005550199"), "1 800-555-0199");
  assert.equal(formatPhone("call the office"), "call the office");
});

test("listing Call link uses the Canadian parser (extensions no longer glued on)", () => {
  const events = src("src/lib/ranking/events.ts");
  assert.match(events, /const canadian = telHref\(raw\)/);
  assert.match(src("src/routes/daycare.$slug.tsx"), /data-ke="listing-text"/);
});

// ---------- message layout ----------

const at = (min) => new Date(Date.UTC(2026, 11, 1, 15, 0) + min * 60_000).toISOString();

test("messages: one sender within five minutes is one group; the tail is on the last", () => {
  const rows = groupMessages([
    { id: "a", sender: "parent", createdAt: at(0), mine: true },
    { id: "b", sender: "parent", createdAt: at(1), mine: true },
    { id: "c", sender: "parent", createdAt: at(4), mine: true },
    { id: "d", sender: "provider", createdAt: at(5), mine: false },
    { id: "e", sender: "provider", createdAt: at(20), mine: false },
  ]);
  assert.deepEqual(rows.map((r) => [r.id, r.groupStart, r.groupEnd]), [
    ["a", true, false],
    ["b", false, false],
    ["c", false, true],
    ["d", true, true],
    ["e", true, true],
  ]);
});

test("messages: a time stamp after an hour or a new day, not above every bubble", () => {
  const rows = groupMessages([
    { id: "a", sender: "parent", createdAt: at(0), mine: true },
    { id: "b", sender: "parent", createdAt: at(30), mine: true },
    { id: "c", sender: "parent", createdAt: at(95), mine: true },
    { id: "d", sender: "parent", createdAt: at(96), mine: true },
  ]);
  assert.deepEqual(rows.map((r) => r.stamp), [true, false, true, false]);
  // A stamp also starts a new group.
  assert.equal(rows[2].groupStart, true);
  assert.equal(rows[1].groupEnd, true);
  const days = groupMessages(
    [
      { id: "x", sender: "parent", createdAt: at(0), mine: true },
      { id: "y", sender: "parent", createdAt: at(2), mine: true },
    ],
    { dayKey: (iso) => (iso === at(0) ? "mon" : "tue") },
  );
  assert.deepEqual(days.map((r) => r.stamp), [true, true]);
});

test("messages: status is Sending, Not sent, Sent or Read, and only under the newest of yours", () => {
  assert.equal(deliveryState({ pending: "sending", readers: ["Ana"] }), "sending");
  assert.equal(deliveryState({ pending: "failed", readers: [] }), "failed");
  assert.equal(deliveryState({ readers: [] }), "sent");
  assert.equal(deliveryState({ readers: ["Ana"] }), "read");
  assert.equal(lastMineIndex([{ mine: true }, { mine: false }, { mine: true }, { mine: false }]), 2);
  assert.equal(lastMineIndex([{ mine: false }]), -1);
});

test("swipe to reply follows reading direction (RTL mirrors)", () => {
  assert.equal(replyDragDistance(40, "ltr"), 40);
  assert.equal(replyDragDistance(-40, "ltr"), 0);
  assert.equal(replyDragDistance(-40, "rtl"), 40);
  assert.equal(replyDragDistance(40, "rtl"), 0);
});

test("reply quotes round-trip and stay one short line", () => {
  assert.equal(quoteForReply("> old quote\n\nCan we tour Tuesday at 10?"), "Can we tour Tuesday at 10?");
  assert.equal(quoteForReply("a".repeat(200)).length, 80);
  const body = withReplyQuote("  Yes, 10 works.  ", "Can we tour Tuesday?");
  assert.equal(body, "> Can we tour Tuesday?\n\nYes, 10 works.");
  assert.deepEqual(splitReplyQuote(body), { quote: "Can we tour Tuesday?", rest: "Yes, 10 works." });
  assert.deepEqual(splitReplyQuote("Plain"), { quote: "", rest: "Plain" });
  assert.equal(withReplyQuote("Hi", ""), "Hi");
});

test("inline photos: KidEase media only, image paths only, no credentials", () => {
  const body = "Look! https://media.kidease.ca/journal/a.jpg and https://evil.example/pixel.png https://media.kidease.ca/doc.pdf https://user:pw@media.kidease.ca/b.png, https://media.kidease.ca/c.webp.";
  assert.deepEqual(inlinePhotoUrls(body), ["https://media.kidease.ca/journal/a.jpg", "https://media.kidease.ca/c.webp"]);
  assert.deepEqual(inlinePhotoUrls("no links"), []);
});

test("thread keeps the same send call and shows one status line", () => {
  const chrome = src("src/components/thread-chrome.tsx");
  assert.match(chrome, /data-ke="thread-transcript"/);
  assert.match(chrome, /index === lastMine && !m\.undeliveredToRecipient \? \(\s*<DeliveryLine/);
  assert.match(chrome, /enterKeyHint="send"/);
  assert.match(src("src/styles.css"), /\.ke-thread-bubble\[data-own="true"\] \{ background: #0d1433; color: white; \}/);
  assert.doesNotMatch(chrome, /typing/i, "no typing indicator without a real signal");
  for (const file of ["src/routes/inbox.$id.tsx", "src/components/centre-inbox.tsx"]) {
    const page = src(file);
    assert.match(page, /sendConnectedMessage\(\{ data: \{ conversationId: [^,]+, body: text \} \}\)/, file);
    assert.match(page, /useThreadSend\(/, file);
  }
  assert.match(src("src/lib/use-thread-send.ts"), /hapticLight\(\)/);
});

// ---------- notifications ----------

test("notification buttons: Reply on a thread, Approve only when the daycare side asks", () => {
  assert.equal(notificationActionCategory({ url: "/inbox/abc" }), "message");
  assert.equal(notificationActionCategory({ url: "https://www.kidease.ca/fr/inbox/abc?view=centre" }), "message");
  assert.equal(notificationActionCategory({ url: "/parent?tab=tours" }), null);
  assert.equal(notificationActionCategory({ url: "/inbox/abc?tour=t1" }), "message", "never guessed");
  assert.equal(notificationActionCategory({ url: "/inbox/abc?tour=t1", category: "tour_request" }), "tour_request");
  assert.equal(notificationActionCategory({ url: "/inbox/abc", category: "tour_request" }), "message", "no tour id, no Approve");
  assert.deepEqual(notificationButtons("message").map((b) => b.action), ["reply"]);
  assert.deepEqual(notificationButtons("tour_request", "fr").map((b) => b.title), ["Approuver la visite", "Répondre"]);
  assert.deepEqual(notificationButtons(null), []);
});

test("notification buttons open a screen; nothing acts silently", () => {
  assert.equal(notificationActionUrl("/inbox/abc?view=centre", "reply"), "/inbox/abc?view=centre&compose=1");
  assert.equal(notificationActionUrl("https://www.kidease.ca/inbox/abc?tour=t1", "approve_tour"), "/inbox/abc?tour=t1");
  assert.equal(notificationActionUrl("/inbox/abc", null), "/inbox/abc");
  assert.equal(notificationActionUrl("", "reply"), "/notifications");
  const sw = src("public/sw.js");
  assert.match(sw, /function actionPath\(path, action\)/);
  assert.match(sw, /searchParams\.set\("compose", "1"\)/);
  assert.doesNotMatch(sw, /method: "POST"/, "the worker never approves on its own");
});

test("notification payloads: APNs category + thread-id, FCM string data, web push actions", () => {
  assert.deepEqual(apnsActionFields("https://www.kidease.ca/inbox/abc", "message"), { category: "KE_MESSAGE", "thread-id": "abc" });
  assert.deepEqual(apnsActionFields("/x", null), {});
  const data = fcmActionData("tour_request", "en");
  assert.equal(data.category, "KE_TOUR_REQUEST");
  assert.ok(Object.values(data).every((v) => typeof v === "string"));
  assert.deepEqual(JSON.parse(data.actions).map((a) => a.action), ["approve_tour", "reply"]);
  assert.deepEqual(webPushActionFields(null), {});
  const push = src("src/lib/server/push-send.ts");
  assert.match(push, /apnsActionFields\(url, actions\.category\)/);
  assert.match(push, /withFcmActions\(ordinaryFcmMessage/);
  assert.match(src("src/lib/server/web-push-send.ts"), /webPushActionFields\(category, input\.locale\)/);
});

// ---------- copy ----------

test("copy: every key in English, French and all eight packs, no empty strings", () => {
  assert.deepEqual(Object.keys(NATIVE_FEEL_COPY).sort(), [...SHIPPED_LOCALES].sort());
  for (const locale of SHIPPED_LOCALES) {
    const pack = NATIVE_FEEL_COPY[locale];
    for (const key of NATIVE_FEEL_KEYS) {
      assert.equal(typeof pack[key], "string", `${locale}.${key}`);
      assert.ok(pack[key].trim(), `${locale}.${key}`);
    }
    assert.deepEqual(Object.keys(pack).sort(), [...NATIVE_FEEL_KEYS].sort(), locale);
    // Placeholders survive translation.
    for (const key of ["msgReadAt", "msgReadBy", "msgReplyingTo", "contactCallName", "contactTextBody"]) {
      const want = (NATIVE_FEEL_COPY.en[key].match(/\{\w+\}/g) || []).sort();
      assert.deepEqual((pack[key].match(/\{\w+\}/g) || []).sort(), want, `${locale}.${key}`);
    }
  }
  assert.equal(nativeFeelCopy("xx").contactCall, "Call");
  assert.equal(nativeFeelCopy("fr").contactCall, "Appeler");
  assert.equal(fill("Read {time}", { time: "3:41 PM" }), "Read 3:41 PM");
  assert.equal(daycareTextBody("fr", "Casa"), "Bonjour, j’ai trouvé Casa sur KidEase.");
});

// ---------- RTL ----------

const PHYSICAL = /(?<![\w-])(?:-?m[lr]-|p[lr]-|-?left-|-?right-|text-left|text-right|rounded-[lr]-|rounded-[tb][lr]-|rounded-[lr]\b|border-[lr]\b|border-[lr]-|float-left|float-right)/;

test("RTL: new native modules use start / end, never left / right", () => {
  assert.equal(isRtl("ar"), true);
  for (const file of [
    "src/components/contact-actions.tsx",
    "src/components/swipe-reply.tsx",
    "src/components/action-sheet.tsx",
    "src/components/pull-to-refresh.tsx",
    "src/components/native-feel-boot.tsx",
    "src/components/inbox-row.tsx",
  ]) {
    const classes = (src(file).match(/className=(?:"[^"]*"|\{[^}]*\})/g) || []).join(" ");
    assert.doesNotMatch(classes, PHYSICAL, file);
  }
  const css = src("src/native-feel.css").replace(/\/\*[\s\S]*?\*\//g, "");
  assert.doesNotMatch(css, /\b(?:margin|padding|border)-(?:left|right)\b|\b(?:left|right)\s*:|border-(?:top|bottom)-(?:left|right)-radius/, "native-feel.css");
  // Bubble tails use logical corners.
  const chrome = src("src/components/thread-chrome.tsx");
  assert.doesNotMatch(chrome, /rounded-b[lr]-md/);
  assert.match(src("src/styles.css"), /data-group-end="true".*border-end-end-radius/);
  assert.match(src("src/styles.css"), /data-group-end="true".*border-end-start-radius/);
  // Phone numbers stay left-to-right inside Arabic text.
  assert.match(src("src/components/contact-actions.tsx"), /dir="ltr"/);
});

// ---------- form fields ----------

function walk(dir, out = []) {
  for (const name of readdirSync(dir)) {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) walk(path, out);
    else if (path.endsWith(".tsx")) out.push(path);
  }
  return out;
}

function jsxTags(text, name) {
  const found = [];
  const re = new RegExp(`<(${name})\\b`, "g");
  let m;
  while ((m = re.exec(text))) {
    let depth = 0;
    let j = m.index;
    for (; j < text.length; j += 1) {
      const c = text[j];
      if (c === "{") depth += 1;
      else if (c === "}") depth -= 1;
      else if (c === ">" && depth === 0) break;
    }
    found.push({ tag: text.slice(m.index, j + 1), line: text.slice(0, m.index).split("\n").length });
  }
  return found;
}

function attr(tag, name) {
  const m = new RegExp(`\\b${name}=(?:"([^"]*)"|\\{([^}]*)\\})`).exec(tag);
  return m ? (m[1] ?? m[2]) : null;
}

test("forms: every phone, email, code and postal field sets the right keyboard and autofill", () => {
  const problems = [];
  for (const file of walk(join(root, "src"))) {
    const text = readFileSync(file, "utf8");
    const rel = relative(root, file);
    for (const { tag, line } of jsxTags(text, "input|Input")) {
      const type = attr(tag, "type") || "";
      if (/checkbox|radio|file|hidden|submit|range|color/.test(type)) continue;
      const ac = attr(tag, "autoComplete");
      const im = attr(tag, "inputMode") || "";
      const named = [attr(tag, "id"), attr(tag, "name"), attr(tag, "value")].join(" ");
      const where = `${rel}:${line}`;
      if (/tel/.test(type) || /tel/.test(im) || /phone/i.test(named)) {
        if (!ac) problems.push(`${where} phone field needs autoComplete`);
        if (!/tel/.test(type) && !/tel/.test(im)) problems.push(`${where} phone field needs type="tel" or inputMode="tel"`);
      }
      if (/email/.test(type) && !ac) problems.push(`${where} email field needs autoComplete`);
      if (/one-time-code/.test(ac || "") && !im) problems.push(`${where} code field needs inputMode`);
      if (/postal/i.test(named) && !/postal-code/.test(ac || "")) problems.push(`${where} postal field needs autoComplete="postal-code"`);
      if (type === "search" && !/enterKeyHint="search"/.test(tag)) problems.push(`${where} search field needs enterKeyHint="search"`);
    }
    // Wrapped fields (<Field value={...phone} />) pass a kind for lib/field-hints.
    for (const { tag, line } of jsxTags(text, "Field")) {
      const value = attr(tag, "value") || "";
      if (/phone|email|postal/i.test(value) && !/\bkind=|type="(?:tel|email)"/.test(tag)) {
        problems.push(`${rel}:${line} <Field> for ${value} needs kind=`);
      }
    }
  }
  assert.deepEqual(problems, []);
});

test("field hints: tel, email, postal and code keyboards", () => {
  assert.deepEqual(
    [fieldHints("tel").inputMode, fieldHints("tel").autoComplete, fieldHints("work-tel").autoComplete],
    ["tel", "tel", "work tel"],
  );
  assert.equal(fieldHints("email").autoCapitalize, "off");
  assert.equal(fieldHints("postal").autoComplete, "postal-code");
  assert.equal(fieldHints("postal").inputMode, "text", "Canadian postal codes have letters");
  assert.equal(fieldHints("otp").inputMode, "numeric");
  assert.equal(fieldHints("otp").autoComplete, "one-time-code");
});

// ---------- wiring ----------

test("wiring: boot script, boot component, stylesheet, and phone sheets", () => {
  const rootRoute = src("src/routes/__root.tsx");
  assert.match(rootRoute, /<script src="\/ui-platform-boot\.js\?v=1" \/>/);
  assert.match(rootRoute, /<NativeFeelBoot \/>/);
  assert.match(src("src/styles.css"), /@import "\.\/native-feel\.css";/);
  const css = src("src/native-feel.css");
  // Body text keeps the brand face, size and weight on every platform (no system font swap).
  assert.doesNotMatch(css, /--font-sans/);
  assert.doesNotMatch(css, /-apple-system,|Roboto/);
  // Dynamic Type multiplies the app's own Text size on the 14px root; it never replaces it.
  assert.match(css, /html\[data-type-scale\] \{\s*font-size: calc\(14px \* var\(--ke-text-scale, 1\) \* var\(--ke-type-scale, 1\)\);/);
  // An engine that ignores the Dynamic Type probe leaves the 1px marker: no scale is applied.
  const boot = src("src/components/native-feel-boot.tsx");
  assert.match(boot, /font-size:1px;font:-apple-system-body;/);
  assert.match(boot, /px >= PROBE_FLOOR_PX \? dynamicTypeScale\(px\) : 1/);
  // Tap a bubble to see its time.
  assert.match(src("src/components/thread-chrome.tsx"), /data-ke="bubble-time"/);
  assert.match(css, /prefers-reduced-motion/);
  // Saved theme choices and Kyle's Light default are untouched.
  assert.match(src("src/lib/theme.ts"), /DEFAULT_THEME_PREFERENCE: ThemePreference = "light"/);
  // A modal that covers the screen sits at the bottom on a phone.
  const centred = [];
  for (const file of walk(join(root, "src"))) {
    for (const [index, lineText] of readFileSync(file, "utf8").split("\n").entries()) {
      if (!/role="(?:alert)?dialog"/.test(lineText) || !/fixed inset-0/.test(lineText)) continue;
      if (/(?:^|[\s"])(?:place-items-center|items-center)(?=[\s"])/.test(lineText)) centred.push(`${relative(root, file)}:${index + 1}`);
    }
  }
  assert.deepEqual(centred, []);
});
