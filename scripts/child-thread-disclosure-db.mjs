function client() {
  const sql = globalThis.__childThreadSql;
  if (!sql) throw new Error("test database is not ready");
  return sql;
}

export const dbSource = "pglite";

export async function getSql() {
  return client();
}

export function getSqlWithin() {
  return getSql();
}

export async function getPglite() {
  throw new Error("this test uses the sql client");
}

export async function ensureDbReady() {}
