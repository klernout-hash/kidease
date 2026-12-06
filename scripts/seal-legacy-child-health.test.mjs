import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { test } from "node:test";
import { openHealth, sealHealth } from "../src/lib/child-health-crypto.ts";
import { countingSelects, runBackfill } from "./ops/seal-legacy-child-health.mjs";

function fixture() {
  const env = { CHILD_HEALTH_KEY: randomBytes(32).toString("hex"), CONFIRM_SEAL_CHILD_HEALTH: "yes" };
  const value = "  sensitive example note\n";
  const sealed = sealHealth("another sensitive example", env);
  const values = new Map([["private_id", value], ["existing", sealed], ["blank", "\t"], ["null", null]]);
  const calls = [];
  const updates = [];
  const output = [];
  const countSql = countingSelects.find(([field]) => field === "children.allergies")[1];
  const db = {
    async query(sql, params = []) {
      calls.push(sql);
      if (sql.includes("from pg_attribute")) {
        return { rows: [{ present: params[0] === "children" && ["allergies", "medical_notes"].includes(params[1]) }] };
      }
      const rows = Array.from(values, ([id, value]) => ({ id, value }));
      const eligible = rows.filter(({ value }) => value?.trim() && !value.startsWith("ke1:"));
      if (sql === countSql) {
        return { rows: [{ scanned: rows.length, already_sealed: rows.length - eligible.length - 2, would_seal: eligible.length }] };
      }
      if (sql === countingSelects.find(([field]) => field === "children.medical_notes")[1]) {
        return { rows: [{ scanned: 0, already_sealed: 0, would_seal: 0 }] };
      }
      if (sql.startsWith("select id, value")) {
        assert.match(sql, /btrim\(value,/);
        assert.match(sql, /left\(value, 4\) <> 'ke1:'/);
        return { rows: eligible };
      }
      if (sql.startsWith("update")) {
        assert.equal(sql, "update children set allergies = $2 where id = $1 and (allergies) = $3");
        updates.push(params);
        const [id, replacement, old] = params;
        if (values.get(id) !== old) return { rowCount: 0 };
        values.set(id, replacement);
        return { rowCount: 1 };
      }
      assert.match(sql, /^(begin isolation level repeatable read|commit|rollback)$/);
      return { rows: [] };
    },
  };
  return { db, env, calls, updates, output, values, value, sealed };
}

function assertPrivate(f) {
  const logs = f.output.join("\n");
  for (const secret of [f.value.trim(), f.sealed, f.env.CHILD_HEALTH_KEY, "private_id"]) {
    assert.equal(logs.includes(secret), false);
  }
}

test("dry run only executes count and schema SELECTs without a key", async () => {
  const f = fixture();
  await runBackfill(f.db, { env: {}, output: (line) => f.output.push(line) });
  assert.ok(f.calls.every((sql) => sql.startsWith("select") && !sql.startsWith("select id, value")));
  for (const [, sql] of countingSelects) assert.ok(f.output.includes(sql));
  assert.match(f.output.join("\n"), /"scanned":4,"already_sealed":1,"would_seal":1,"skipped":2/);
  assertPrivate(f);
});

test("apply uses the original value in the update guard and a second apply changes nothing", async () => {
  const f = fixture();
  const run = () => runBackfill(f.db, { args: ["--apply"], env: f.env, output: (line) => f.output.push(line) });
  await run();
  assert.equal(f.calls[0], "begin isolation level repeatable read");
  assert.equal(f.calls.at(-1), "commit");
  assert.equal(f.updates.length, 1);
  assert.deepEqual([f.updates[0][0], f.updates[0][2]], ["private_id", f.value]);
  assert.equal(openHealth(f.values.get("private_id"), f.env), f.value);
  assert.equal(f.values.get("existing"), f.sealed);
  await run();
  assert.equal(f.updates.length, 1);
  assert.match(f.output.join("\n"), /"scanned":4,"already_sealed":2,"sealed":0,"skipped":2/);
  assertPrivate(f);
});

test("apply refuses missing confirmation and invalid keys before querying", async () => {
  const f = fixture();
  for (const [env, error] of [
    [{ CHILD_HEALTH_KEY: f.env.CHILD_HEALTH_KEY }, /CONFIRM_SEAL_CHILD_HEALTH/],
    [{ CONFIRM_SEAL_CHILD_HEALTH: "yes" }, /valid CHILD_HEALTH_KEY/],
    [{ ...f.env, CHILD_HEALTH_KEY: "!".concat(f.env.CHILD_HEALTH_KEY) }, /valid CHILD_HEALTH_KEY/],
  ]) {
    await assert.rejects(runBackfill(f.db, { args: ["--apply"], env }), error);
  }
  assert.deepEqual(f.calls, []);
});

test("a query error rolls back without exposing driver details", async () => {
  const f = fixture();
  const db = {
    async query(sql, params) {
      if (sql.startsWith("update")) throw new Error(f.value);
      return f.db.query(sql, params);
    },
  };
  await assert.rejects(
    runBackfill(db, { args: ["--apply"], env: f.env, output: (line) => f.output.push(line) }),
    { message: "Child health backfill failed." },
  );
  assert.equal(f.calls.at(-1), "rollback");
  assert.deepEqual(f.output, []);
});
