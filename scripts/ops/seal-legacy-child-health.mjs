import { resolve } from "node:path";
import { pathToFileURL } from "node:url";
import pg from "pg";
import { childHealthKey, openHealth, sealHealth } from "../../src/lib/child-health-crypto.ts";
import { postgresPoolUrl } from "../../src/lib/pg-url.ts";

const textColumns = {
  children: ["allergies", "medical_notes", "medications", "doctor_name", "doctor_phone",
    "emergency_name", "emergency_phone", "notes", "immunization_note", "immunization_status", "diet", "foods_avoid"],
  care_medications: ["name", "dosage", "instructions"],
  care_medication_logs: ["notes"],
  daily_journals: ["body"],
  attendance: ["notes"],
  care_day_notes: ["food", "nap", "incident"],
  care_incidents: ["location", "description", "action_taken"],
  serious_incidents: ["summary"],
  family_documents: ["file_name"],
};

const targets = Object.entries(textColumns).flatMap(([table, columns]) =>
  columns.map((column) => ({ table, column, label: column, value: column, write: `${column} = $2` })),
);
targets.push({
  table: "care_floor_records",
  column: "payload",
  label: "payload.note",
  value: "case when kind in ('toilet', 'event') and jsonb_typeof(payload->'note') = 'string' then payload->>'note' end",
  write: "payload = jsonb_set(payload, '{note}', to_jsonb($2::text))",
});

targets.push({
  table: "centre_tool_records",
  column: "payload",
  label: "payload.note",
  value: "case when kind = 'observation' and jsonb_typeof(payload->'note') = 'string' then payload->>'note' end",
  write: "payload = jsonb_set(payload, '{note}', to_jsonb($2::text))",
});

// Match String.trim() so whitespace-only values are skipped without changing stored text.
const whitespace = String.raw`U&'\0009\000A\000B\000C\000D\0020\00A0\1680\2000\2001\2002\2003\2004\2005\2006\2007\2008\2009\200A\2028\2029\202F\205F\3000\FEFF'`;
const hasColumnSql = `select exists (
  select 1 from pg_attribute
  where attrelid = to_regclass($1) and attname = $2 and attnum > 0 and not attisdropped
) as present`;

function sqlFor(target) {
  const { table, value, write } = target;
  const eligible = `btrim(value, ${whitespace}) <> '' and left(value, 4) <> 'ke1:'`;
  const source = `from (select id, ${value} as value from ${table}) as health`;
  return {
    count: `select count(*)::int as scanned,
  count(*) filter (where left(value, 4) = 'ke1:')::int as already_sealed,
  count(*) filter (where ${eligible})::int as would_seal
${source};`,
    candidates: `select id, value ${source} where ${eligible}`,
    update: `update ${table} set ${write} where id = $1 and (${value}) = $3`,
  };
}

export const countingSelects = targets.map((target) => [`${target.table}.${target.label}`, sqlFor(target).count]);

export function applyRequested(args, env) {
  if (args.length === 0) return false;
  if (args.length !== 1 || args[0] !== "--apply") throw new Error("Expected no arguments or --apply.");
  if (env.CONFIRM_SEAL_CHILD_HEALTH !== "yes") throw new Error("Apply requires CONFIRM_SEAL_CHILD_HEALTH=yes.");
  if (!childHealthKey(env)) throw new Error("Apply requires a valid CHILD_HEALTH_KEY.");
  return true;
}

export async function runBackfill(db, { args = [], env = process.env, output = console.log } = {}) {
  const apply = applyRequested(args, env);
  const results = [];
  if (apply) await db.query("begin isolation level repeatable read");
  try {
    for (const target of targets) {
      const { table, column, label } = target;
      const { count, candidates, update } = sqlFor(target);
      const name = `${table}.${label}`;
      const { rows: [{ present }] } = await db.query(hasColumnSql, [table, column]);
      if (!present && table === "children" && ["allergies", "medical_notes"].includes(column)) {
        throw new Error("Required child health column is missing.");
      }
      const counts = present ? (await db.query(count)).rows[0] : { scanned: 0, already_sealed: 0, would_seal: 0 };
      const { scanned, already_sealed, would_seal } = counts;
      let sealed = 0;
      if (apply && would_seal > 0) {
        const { rows } = await db.query(candidates);
        for (const { id, value } of rows) {
          const encrypted = sealHealth(value, env);
          if (!encrypted?.startsWith("ke1:") || openHealth(encrypted, env) !== value) {
            throw new Error("Health text did not round-trip.");
          }
          sealed += (await db.query(update, [id, encrypted, value])).rowCount;
        }
      }
      results.push({ name, count, scanned, already_sealed, would_seal, sealed });
    }
    if (apply) await db.query("commit");
  } catch {
    if (apply) await db.query("rollback").catch(() => undefined);
    throw new Error("Child health backfill failed.");
  }
  for (const { name, count, scanned, already_sealed, would_seal, sealed } of results) {
    output(count);
    output(JSON.stringify({
      column: name,
      scanned,
      already_sealed,
      ...(apply ? { sealed } : { would_seal }),
      skipped: scanned - already_sealed - (apply ? sealed : would_seal),
    }));
  }
}

async function main(args, env) {
  try {
    applyRequested(args, env);
  } catch (error) {
    console.error(error.message);
    return 1;
  }
  let client;
  try {
    const url = new URL(env.DATABASE_URL);
    if (!["postgres:", "postgresql:"].includes(url.protocol) || /-pooler\./i.test(url.hostname)) {
      throw new Error();
    }
    client = new pg.Client({ connectionString: postgresPoolUrl(url.toString()) });
    // Driver errors can include query parameters or connection details.
    client.on("error", () => { process.exitCode = 1; });
    await client.connect();
    await runBackfill(client, { args, env });
    return 0;
  } catch {
    console.error("Child health backfill failed. Check the unpooled database configuration and schema.");
    return 1;
  } finally {
    await client?.end().catch(() => { process.exitCode = 1; });
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(resolve(process.argv[1])).href) {
  process.exitCode = (await main(process.argv.slice(2), process.env)) || process.exitCode || 0;
}
