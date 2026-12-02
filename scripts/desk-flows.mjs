/**
 * Table-driven cross-desk flows (scripts/desk-flows.json).
 *
 * For each row: snapshot every observer desk (bell badge, watched selectors),
 * run the actor's action, then check the observer's UI, the alert side (bell,
 * /notifications text + locale + local time, "Needs your attention", mark read)
 * and the outbound side from the preview's mail/SMS/push log lines. Nothing is
 * sent for real: without RESEND/SENDGRID/Twilio keys the server only logs
 * "[kidease-mail] <to> <subject>" (src/lib/server/notify.ts), and the outbound
 * gate logs "[kidease-outbound] blocked". SMS and push flags stay off.
 *
 * No Playwright import here: the caller passes a browser. Pure helpers are
 * exported for scripts/desk-screens.test.mjs.
 */
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
export const FLOW_DESKS = ["guest", "parent", "daycare", "staff", "admin", "government"];
const STEP_KEYS = ["goto", "reload", "click", "fill", "press", "select", "wait", "expectText"];

export function loadFlows(file = join(here, "desk-flows.json")) {
  return JSON.parse(readFileSync(file, "utf8"));
}

/** Throws on a malformed table, so a bad row fails the unit test, not a CI run. */
export function validateFlows(doc) {
  const errors = [];
  const ids = new Set();
  if (!Array.isArray(doc?.flows)) errors.push("flows must be an array");
  for (const [i, row] of (doc?.flows ?? []).entries()) {
    const at = `flows[${i}] ${row?.id ?? ""}`;
    if (!row?.id || !/^[a-z0-9-]+$/.test(row.id)) errors.push(`${at}: id must be kebab-case`);
    if (ids.has(row.id)) errors.push(`${at}: duplicate id`);
    ids.add(row.id);
    if (!row.feature) errors.push(`${at}: feature is required`);
    if (!FLOW_DESKS.includes(row.actor)) errors.push(`${at}: actor must be one of ${FLOW_DESKS.join(", ")}`);
    const type = row.action?.type;
    if (type !== "fixture" && type !== "steps") errors.push(`${at}: action.type must be fixture or steps`);
    if (type === "steps") for (const step of row.action.steps ?? []) checkStep(step, at, errors);
    if (!Array.isArray(row.observers) || !row.observers.length) errors.push(`${at}: observers must be a non-empty array`);
    for (const obs of row.observers ?? []) {
      if (!FLOW_DESKS.includes(obs.desk)) errors.push(`${at}: observer desk ${obs.desk}`);
      for (const ui of obs.ui ?? []) {
        if (!ui.name) errors.push(`${at}: ui check needs a name`);
        for (const step of ui.steps ?? []) checkStep(step, at, errors);
        if (!ui.text && !ui.selector) errors.push(`${at}: ui ${ui.name} needs text or selector`);
        if (ui.text) regex(ui.text, `${at} ui ${ui.name}`, errors);
      }
      const alert = obs.alert;
      if (alert) {
        if (!["increment", "nonzero", "any"].includes(alert.bell)) errors.push(`${at}: alert.bell must be increment, nonzero or any`);
        if (obs.desk === "guest") errors.push(`${at}: a guest has no alerts`);
        if (alert.notifications) regex(alert.notifications.text, `${at} notifications`, errors);
        if (alert.attention) regex(alert.attention.text, `${at} attention`, errors);
      }
      const out = obs.outbound;
      if (out) {
        if (out.email && !out.email.to) errors.push(`${at}: outbound.email.to is required`);
        for (const ch of ["sms", "push"]) if (out[ch] && out[ch] !== "held" && out[ch] !== "queued") errors.push(`${at}: outbound.${ch} must be held or queued`);
      }
    }
  }
  if (errors.length) throw new Error(`desk-flows.json:\n${errors.join("\n")}`);
  return doc;
}

function checkStep(step, at, errors) {
  const keys = Object.keys(step || {}).filter((k) => STEP_KEYS.includes(k));
  if (keys.length !== 1) errors.push(`${at}: step ${JSON.stringify(step)} needs exactly one of ${STEP_KEYS.join(", ")}`);
  if (step?.goto && !String(step.goto).startsWith("/")) errors.push(`${at}: goto must be a path on the preview, got ${step.goto}`);
}

function regex(src, at, errors) {
  try {
    new RegExp(src, "i");
  } catch {
    errors.push(`${at}: bad regex ${src}`);
  }
}

/**
 * The loopback role fixture's password, read from the seed route so it is never copied.
 * Only used to answer the admin step-up prompt on the local preview.
 */
export function fixturePassword(root = join(here, "..")) {
  try {
    const seed = readFileSync(join(root, "src", "routes", "api", "e2e-seed.ts"), "utf8");
    return (seed.match(/const PASSWORD = "([^"]+)"/) || [])[1] || "";
  } catch {
    return "";
  }
}

export function fill(value, stamp) {
  return String(value ?? "").replaceAll("{stamp}", stamp).replaceAll("{fixturePassword}", fixturePassword());
}

/** Outbound log lines between two points, split by channel. */
export function parseOutbound(lines) {
  const email = [];
  const sms = [];
  const push = [];
  const blocked = [];
  for (const line of lines) {
    if (line.includes("[kidease-mail]")) {
      const rest = line.slice(line.indexOf("[kidease-mail]") + 14).trim();
      const to = (rest.match(/[^\s<>"]+@[^\s<>"]+/) || [])[0] || "";
      email.push({ to, line: rest.slice(0, 240) });
    }
    if (line.includes("[kidease-sms]") && /ok: true|sid/.test(line)) sms.push(line.slice(0, 200));
    if (line.includes("[kidease-push]") && /\bsent\b|ok: true|delivered/i.test(line)) push.push(line.slice(0, 200));
    if (line.includes("[kidease-outbound] blocked")) blocked.push(line.slice(0, 200));
  }
  return { email, sms, push, blocked };
}

/** French or English, from the words in a subject line. */
export function guessLang(text) {
  if (/[àâçéèêëîïôûùüÿœ]|\b(?:votre|nouveau|nouvelle|message de|visite|place|pour|de la)\b/i.test(text)) return "fr";
  return "en";
}

export async function runFlows(browser, { base, seed, seedBodies, outboxLines, outboxActive, newContext, settle, flowsFile }) {
  const doc = validateFlows(loadFlows(flowsFile));
  const stamp = `Desk screens ${Date.now().toString(36)}`;
  const contexts = new Map();
  const dialogs = [];
  const page = async (desk, locale = "en") => {
    const key = `${desk}|${locale}`;
    if (!contexts.has(key)) {
      contexts.set(key, (async () => {
        const ctx = await newContext({ desk, locale });
        // A non-English observer also saves that language on the account, so mail and alerts can follow it.
        // Each context saves its language on the account, so mail and alerts can follow it
        // and an earlier French observer does not leave the account in French.
        if (desk !== "guest") await seed(ctx.request, { ...seedBodies[desk], locale });
        const p = await ctx.newPage();
        p.on("dialog", (d) => {
          dialogs.push(d.message().slice(0, 200));
          d.accept().catch(() => undefined);
        });
        return { ctx, page: p };
      })());
    }
    return (await contexts.get(key)).page;
  };
  // Seed everyone first so fixture rows have their data.
  for (const desk of ["daycare", "parent", "staff", "admin", "government"]) await page(desk);

  const textOf = (p) => p.locator("body").innerText().catch(() => "");
  const hasText = async (p, src, ms = 8000) =>
    p.waitForFunction((s) => new RegExp(s, "i").test(document.body.innerText || ""), src, { timeout: ms }).then(() => true).catch(() => false);

  async function runSteps(p, steps) {
    for (const step of steps ?? []) {
      try {
        if (step.goto) await settle(p, base + fill(step.goto, stamp));
        else if (step.reload) await p.reload({ waitUntil: "domcontentloaded" }).then(() => p.waitForTimeout(800));
        else if (step.wait) await p.waitForTimeout(Number(step.wait));
        else if (step.expectText) {
          if (!(await hasText(p, fill(step.expectText, stamp)))) throw new Error(`text ${fill(step.expectText, stamp)} not shown`);
        } else if (step.click) {
          let loc = p.locator(step.click);
          if (step.text) loc = loc.filter({ hasText: new RegExp(step.text, "i") });
          if (!(await loc.count()) && step.fallback) loc = p.locator(step.fallback);
          if (!(await loc.count()) && step.fallbackFirst) loc = p.locator(step.click);
          await loc.first().click({ timeout: 8000 });
          await p.waitForTimeout(400);
        } else if (step.fill) await p.locator(step.fill).first().fill(fill(step.value, stamp), { timeout: 8000 });
        else if (step.press) await p.locator(step.press).first().press(step.key || "Enter", { timeout: 8000 });
        else if (step.select) await p.locator(step.select).first().selectOption({ index: Number(step.index ?? 0) }, { timeout: 8000 });
      } catch (err) {
        if (step.optional) continue;
        // Where the step was, so a moved control can be found from the CI log.
        const where = await p
          .evaluate(() => `${location.pathname}${location.search} markers: ${[...new Set([...document.querySelectorAll("[data-ke]")].filter((el) => el.getBoundingClientRect().height > 0).map((el) => el.dataset.ke))].slice(0, 40).join(",")}`)
          .catch(() => "");
        throw new Error(`${Object.keys(step).find((k) => STEP_KEYS.includes(k))} ${JSON.stringify(step).slice(0, 120)}: ${String(err?.message || err).split("\n")[0]} @ ${where}`);
      }
    }
  }

  /**
   * Unread count from /notifications once its list has loaded (rows, the empty state, or the
   * load error). The header badge is read too. `state` says which one the page showed.
   */
  async function bellCount(p, locale) {
    await settle(p, `${base}${locale === "fr" ? "/fr/notifications" : "/notifications"}`);
    const state = await p
      .waitForFunction(
        () => {
          if (document.querySelector("[data-ke='notification-row']")) return "rows";
          if (document.querySelector("main ul [role='alert']")) return "error";
          if (document.querySelector("main ul [data-ke='empty-state'], main ul a[href*='/search']")) return "empty";
          if (location.pathname.includes("/login")) return "signed-out";
          return false;
        },
        null,
        { timeout: 20000, polling: 200 },
      )
      .then((h) => h.jsonValue())
      .catch(() => "timeout");
    const badge = await p.locator("[data-ke='notification-unread']").first().innerText().catch(() => "");
    const rows = await p.locator("[data-ke='notification-row']").count().catch(() => 0);
    const dots = await p.locator("[data-ke='notification-row'] span.bg-danger").count().catch(() => 0);
    const n = Number(String(badge).replace(/\D/g, "")) || 0;
    return { badge: n, unreadRows: dots, rows, state, count: Math.max(n, dots) };
  }

  const results = [];
  for (const row of doc.flows) {
    const out = { id: row.id, feature: row.feature, actor: row.actor, action: row.action.type, observers: [], ok: true, error: null };
    const before = new Map();
    for (const obs of row.observers) {
      const p = await page(obs.desk, obs.locale || "en");
      // The account's saved language is per account, not per browser: set it for this observer.
      if (obs.desk !== "guest") await seed(p.context().request, { ...seedBodies[obs.desk], locale: obs.locale || "en" }).catch(() => undefined);
      const snap = { bell: obs.alert ? await bellCount(p, obs.locale) : null, selectors: {} };
      for (const ui of obs.ui ?? []) {
        if (!ui.selector) continue;
        await runSteps(p, ui.steps).catch(() => undefined);
        snap.selectors[ui.name] = (await p.locator(ui.selector).first().innerText().catch(() => "")).trim();
      }
      before.set(obs, snap);
    }
    const mark = outboxLines.length;
    if (row.action.type === "steps") {
      const actorPage = await page(row.actor);
      // A fresh sign-in for the actor, so step-up checks (admin decisions) see a recent session.
      if (row.actor !== "guest") await seed(actorPage.context().request, { ...seedBodies[row.actor], locale: "en" }).catch(() => undefined);
      dialogs.length = 0;
      try {
        await runSteps(actorPage, row.action.steps);
      } catch (err) {
        out.error = `action failed: ${err.message}`;
      }
      // What the actor saw right after: toasts, status lines, errors.
      out.actorSaw = await actorPage
        .locator("[role='status'],[role='alert'],[data-sonner-toast]")
        .allInnerTexts()
        .then((list) => list.map((t) => t.replace(/\s+/g, " ").trim()).filter(Boolean).slice(0, 6))
        .catch(() => []);
      out.actorSaw.push(...dialogs.map((m) => `dialog: ${m}`));
    }
    await (await page(row.actor)).waitForTimeout(2000);
    const outbound = parseOutbound(outboxLines.slice(mark));
    out.serverLog = outboxLines.slice(mark).slice(0, 40).map((l) => l.slice(0, 300));

    for (const obs of row.observers) {
      const p = await page(obs.desk, obs.locale || "en");
      const snap = before.get(obs);
      const checks = [];
      const add = (name, ok, detail = "") => checks.push({ name, ok: Boolean(ok), detail: String(detail).replace(/\s+/g, " ").slice(0, 240) });
      for (const ui of obs.ui ?? []) {
        try {
          await runSteps(p, ui.steps);
          if (ui.selector) {
            const now = (await p.locator(ui.selector).first().innerText().catch(() => "")).trim();
            const was = snap.selectors[ui.name] ?? "";
            add(`ui: ${ui.name}`, ui.changes ? now && now !== was : Boolean(now), `"${was}" -> "${now}"`);
          } else {
            const ok = await hasText(p, fill(ui.text, stamp));
            add(`ui: ${ui.name}`, ok, ok ? `shows /${fill(ui.text, stamp)}/` : (await textOf(p)).slice(0, 160));
          }
        } catch (err) {
          add(`ui: ${ui.name}`, false, err.message);
        }
      }
      if (obs.alert) {
        const a = obs.alert;
        const after = await bellCount(p, obs.locale);
        const bellOk = a.bell === "increment" ? after.count > (snap.bell?.count ?? 0) : a.bell === "nonzero" ? after.count > 0 : true;
        add("alert: bell badge", bellOk, `${snap.bell?.count ?? 0} -> ${after.count} (badge ${after.badge}, unread rows ${after.unreadRows} of ${after.rows}, page ${after.state})`);
        if (a.notifications) {
          const rowLoc = p.locator("[data-ke='notification-row']").filter({ hasText: new RegExp(fill(a.notifications.text, stamp), "i") }).first();
          const found = (await rowLoc.count()) > 0;
          add("alert: /notifications item", found, found ? (await rowLoc.innerText()).slice(0, 120) : `no row matching /${a.notifications.text}/`);
          const lang = await p.evaluate(() => document.documentElement.lang).catch(() => "");
          const wantLocale = obs.locale || "en";
          add("alert: notifications locale", lang.toLowerCase().startsWith(wantLocale), `lang="${lang}" want ${wantLocale}`);
          if (found) {
            const time = await rowLoc.locator("time").first().evaluate((el) => ({ dt: el.getAttribute("datetime"), label: el.textContent })).catch(() => null);
            const age = time?.dt ? Date.now() - Date.parse(time.dt) : NaN;
            add("alert: local time", Boolean(time?.label?.trim()) && Number.isFinite(age) && age > -120000 && age < 24 * 3600 * 1000, time ? `${time.label} (${time.dt})` : "no <time>");
          }
        }
        if (a.attention) {
          await settle(p, base + a.attention.path);
          const area = p.locator("[data-ke='attention-list'],[data-ke='gov-needs-attention'],section:has-text('Needs your attention'),section:has-text('Needs you now')").first();
          const areaText = (await area.innerText().catch(() => "")) || "";
          const ok = new RegExp(fill(a.attention.text, stamp), "i").test(areaText);
          add("alert: needs-attention list", ok, areaText ? areaText.slice(0, 160) : "no attention area on the page");
        }
        if (a.markRead) {
          await bellCount(p, obs.locale);
          const all = p.locator("[data-ke='notifications-mark-all']");
          if (await all.count()) await all.first().click().catch(() => undefined);
          await p.waitForTimeout(800);
          const cleared = await bellCount(p, obs.locale);
          add("alert: mark read clears badge", cleared.count === 0, `after mark read: ${cleared.count}`);
        }
      }
      if (obs.outbound) {
        const o = obs.outbound;
        if (!outboxActive) add("outbound: capture", false, "preview was not started by this script, so its mail log is not visible");
        else {
          if (o.email) {
            // The recipient's own mail first; an admin alert to someone else does not count.
            const hit =
              outbound.email.find((m) => m.to.toLowerCase() === o.email.to.toLowerCase()) ??
              outbound.email.find((m) => new RegExp(o.email.subject, "i").test(m.line));
            const blockedHit = outbound.blocked.find((l) => /email/.test(l));
            add("outbound: email queued", Boolean(hit || blockedHit), hit ? hit.line : blockedHit ? `gated: ${blockedHit}` : `no [kidease-mail] line (${outbound.email.length} other mail lines)`);
            if (hit) {
              add("outbound: email recipient", hit.to.toLowerCase() === o.email.to.toLowerCase(), `to ${hit.to}`);
              add("outbound: email template", new RegExp(o.email.subject, "i").test(hit.line), hit.line.slice(0, 120));
              if (o.email.lang) add("outbound: email language", guessLang(hit.line) === o.email.lang, `looks ${guessLang(hit.line)}, want ${o.email.lang}`);
            }
          }
          if (o.sms === "held") add("outbound: SMS held (flag off)", outbound.sms.length === 0, outbound.sms[0] || "no SMS sent");
          if (o.push === "held") add("outbound: push held (flag off)", outbound.push.length === 0, outbound.push[0] || "no push sent");
        }
      }
      const ok = checks.every((c) => c.ok);
      if (!ok) out.ok = false;
      out.observers.push({ desk: obs.desk, locale: obs.locale || "en", ok, checks });
    }
    if (out.error) out.ok = false;
    results.push(out);
    console.log(`${out.ok ? "PASS" : "FAIL"} ${row.id}${out.error ? ` — ${out.error}` : ""}`);
    for (const o of out.observers) for (const c of o.checks) if (!c.ok) console.log(`   ${o.desk}: ${c.name} — ${c.detail}`);
  }
  for (const entry of contexts.values()) await (await entry).ctx.close().catch(() => undefined);
  return { stamp: stamp.replace(/^Desk screens /, ""), flows: results };
}
