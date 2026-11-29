import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { sleepChecksEnabled, sleepSensorWebhookEnabled } from "../src/lib/features.ts";
import {
  endNapJournalLine, logSleepCheck, logSleepCheckAccess, parentNapSummary, parentNapSummaryAccess,
  replaySleepCheck, sleepCheckGaps, sleepExportRows, sleepTimer, startNapSchedule, validateSleepPolicy,
  REPOSITION_COPY,
} from "../src/lib/sleep-checks.ts";
import { gateSleepSensorWebhook, validateSleepSensorPayload } from "../src/lib/sleep-sensor-webhook.ts";

const start = Date.parse("2026-11-28T15:00:00Z");
const at = (seconds) => new Date(start + seconds * 1_000).toISOString();
const policy = { interval_minutes: 5, confirmed_by: "owner", confirmed_at: at(-1) };
const schedule = startNapSchedule("nap", policy, start);
const nap = { ...schedule, ended_at: at(620), date: "2026-11-28", childName: "Child" };
const input = {
  source: "staff", session_id: "nap", client_ts: at(300), breathing_ok: true,
  position: "stomach", observations: ["Normal colour"], note: "",
};
const context = {
  schedule, staffId: "staff-id", ageMonths: 11, serverNowMs: start + 300_001,
  access: { role: "staff", sameCentre: true },
};

test("a nap requires an explicitly confirmed, whole 5–30 minute policy", () => {
  for (const value of [null, {}, { ...policy, confirmed_by: "" }, { ...policy, confirmed_at: "yesterday" },
    { ...policy, confirmed_at: at(1) }, ...[4, 31, 5.5, "5", undefined].map((interval_minutes) => ({ ...policy, interval_minutes }))]) {
    assert.equal(startNapSchedule("nap", value, start), null);
  }
  assert.equal(validateSleepPolicy(policy).data.share_details_with_parents, false);
  assert.equal(startNapSchedule("nap", { ...policy, interval_minutes: 30 }, start).interval_minutes, 30);
});

test("timer changes at exact server boundaries and resets after a logged check", () => {
  for (const [ms, state, late] of [[239_999, "ok", 0], [240_000, "amber", 0], [299_999, "amber", 0],
    [300_000, "red", 0], [300_001, "red", 1]]) {
    assert.deepEqual(sleepTimer(schedule, start + ms), { dueAtMs: start + 300_000, state, late_by_seconds: late });
  }
  const { check, prompt } = logSleepCheck(input, context);
  assert.deepEqual(prompt, REPOSITION_COPY);
  assert.equal(check.late_by_seconds, 1);
  assert.equal(check.client_ts, input.client_ts);
  assert.equal(check.checked_by, context.staffId);
  assert.equal(sleepTimer(schedule, context.serverNowMs, check.checked_at).state, "ok");
  assert.equal(logSleepCheck(input, { ...context, ageMonths: 12 }).prompt, null);
  for (const bad of [{ breathing_ok: "yes" }, { position: "sitting" }, { observations: [] }, { note: null },
    { session_id: "other" }, { child_ids: ["one", "two"] }]) {
    assert.equal(logSleepCheck({ ...input, ...bad }, context), null);
  }
});

test("offline checks preserve tap time and retain receipt lateness while missed intervals surface", () => {
  const { check } = logSleepCheck(replaySleepCheck(input), { ...context, serverNowMs: start + 610_000 });
  assert.equal(check.checked_at, at(610));
  assert.equal(check.client_ts, at(300));
  assert.equal(check.offline_queued, true);
  assert.equal(check.late_by_seconds, 310);
  assert.deepEqual(sleepCheckGaps(nap, [check]), [{ firstDueAtMs: start + 600_000, missedIntervals: 1 }]);
  assert.deepEqual(sleepCheckGaps({ ...nap, ended_at: at(599) }, [check]), []);
  assert.equal(endNapJournalLine(nap), "Rested · 10 min");
  assert.equal(endNapJournalLine(nap, "fr"), "Reposé · 10 min");
});

test("role gates and projections protect child data", () => {
  for (const role of ["guest", "unenrolled", "enrolled", "gov", "admin", "manager"]) {
    assert.equal(logSleepCheckAccess(role, true), 404);
    assert.equal(logSleepCheck(input, { ...context, access: { role, sameCentre: true } }), null);
  }
  for (const role of ["staff", "owner", "manager"]) {
    assert.equal(logSleepCheckAccess(role, true, true), 200);
    assert.equal(logSleepCheckAccess(role, false, true), 404);
  }
  assert.equal(parentNapSummaryAccess("enrolled", true), 200);
  assert.equal(parentNapSummaryAccess("unenrolled", true), 404);
  assert.equal(parentNapSummaryAccess("enrolled", false), 404);
  const access = { role: "enrolled", ownChild: true };
  const { check } = logSleepCheck(input, { ...context, serverNowMs: start + 300_000 });
  const finished = { ...nap, ended_at: at(599) };
  assert.deepEqual(parentNapSummary(access, finished, [check]), {
    started_at: at(0), ended_at: at(599), summary: "Checked every 5 min. All checks were on time.",
  });
  assert.match(parentNapSummary(access, nap, [check]).summary, /Some checks were late/);
  assert.equal(parentNapSummary(access, { ...nap, ended_at: at(100) }, []).summary, "No checks logged.");
  assert.deepEqual(parentNapSummary(access, finished, [check], true).details, [{
    position: "stomach", observations: ["Normal colour"], note: "",
  }]);
  assert.equal(parentNapSummary({ ...access, ownChild: false }, nap, [check], true), null);
  assert.deepEqual(parentNapSummary(access, nap, [{ ...check, session_id: "other" }], true).details, []);
});

test("only the centre owner gets export rows and EN/FR header order is stable", () => {
  const { check } = logSleepCheck(input, context);
  const checks = [{ ...check, staffName: "Staff" }];
  const owner = { role: "owner", sameCentre: true };
  assert.equal(sleepExportRows({ ...owner, role: "manager" }, nap, checks), null);
  assert.equal(sleepExportRows({ ...owner, sameCentre: false }, nap, checks), null);
  assert.deepEqual(sleepExportRows(owner, nap, checks), [
    ["Date", "Child", "Nap start", "Nap end", "Check time", "Staff name", "Observation", "Late"],
    [nap.date, "Child", at(0), at(620), check.checked_at, "Staff", "Normal colour", "Yes"],
  ]);
  assert.deepEqual(sleepExportRows(owner, nap, checks, "fr")[0], [
    "Date", "Enfant", "Début de la sieste", "Fin de la sieste", "Heure de vérification",
    "Nom du membre du personnel", "Observation", "En retard",
  ]);
});

test("sensor webhook verifies raw HMAC and freshness, claims only valid events, and never logs a check", async () => {
  const payload = { device_id: "device", observed_at: at(0), kind: "motion", value: true, unit: "", event_id: "event" };
  const rawBody = JSON.stringify(payload);
  const secret = "test-only";
  const sign = (seconds, body = rawBody) =>
    `t=${seconds},v1=${createHmac("sha256", secret).update(`${seconds}.${body}`).digest("hex")}`;
  const seen = new Set();
  const config = { enabled: true, rawBody, secret, serverNowMs: start, signature: sign(start / 1_000), claimEventId: (id) => {
    if (seen.has(id)) return false;
    seen.add(id);
    return true;
  } };
  assert.deepEqual(await gateSleepSensorWebhook({ ...config, enabled: false }), { ok: false, status: 404 });
  assert.deepEqual(await gateSleepSensorWebhook({ ...config, rawBody: rawBody + " " }), { ok: false, status: 401 });
  for (const offset of [-301, 301]) {
    assert.deepEqual(await gateSleepSensorWebhook({ ...config, signature: sign(start / 1_000 + offset) }), { ok: false, status: 401 });
  }
  assert.deepEqual(await gateSleepSensorWebhook({ ...config, rawBody: "{}", signature: sign(start / 1_000, "{}") }), { ok: false, status: 400 });
  assert.equal(seen.size, 0);
  const result = await gateSleepSensorWebhook({ ...config, signature: sign(start / 1_000 - 300) });
  assert.deepEqual(result, { ok: true, event: { ...payload, source: "sensor" } });
  assert.deepEqual(await gateSleepSensorWebhook(config), { ok: false, status: 409 });
  assert.equal(validateSleepSensorPayload({ ...payload, kind: "sleep_check" }), null);
  assert.equal(logSleepCheck(result.event, context), null);
  assert.equal(logSleepCheck({ ...input, source: "sensor" }, context), null);
});

test("sleep flags default off and the core has no messaging or push integrations", () => {
  assert.equal(sleepChecksEnabled({}), false);
  assert.equal(sleepSensorWebhookEnabled({}), false);
  assert.equal(sleepChecksEnabled({ FEATURE_SLEEP_CHECKS: "1" }), true);
  assert.equal(sleepSensorWebhookEnabled({ FEATURE_SLEEP_SENSOR_WEBHOOK: "1" }), true);
  for (const file of ["sleep-checks", "sleep-sensor-webhook"]) {
    const source = readFileSync(new URL(`../src/lib/${file}.ts`, import.meta.url), "utf8");
    const imports = [...source.matchAll(/^import .* from "([^"]+)";$/gm)].map((match) => match[1]);
    assert.deepEqual(imports.sort(), file === "sleep-checks" ? ["./daily-care.ts", "zod"] : ["node:crypto", "zod"]);
  }
});
