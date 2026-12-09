// ============================================================
// lib/pg.mjs
// Thin PostgreSQL helpers on top of Backend's own `pg` dependency.
// Read-only by default; the only write performed here is a TEMP TABLE
// inside the caller's session, which disappears on disconnect.
// ============================================================
"use strict";

import { requireFromBackend } from "./env.mjs";

export function createClient(env, applicationName = "preflight") {
  const { Client } = requireFromBackend("pg");
  return new Client({
    host: env.db.host,
    port: Number(env.db.port),
    user: env.db.user,
    password: env.db.password,
    database: env.db.name,
    application_name: `skb-loadtest-${env.runTag}-${applicationName}`,
    connectionTimeoutMillis: 5000,
    statement_timeout: 20000,
    query_timeout: 20000,
  });
}

export async function withPg(env, fn, applicationName) {
  const client = createClient(env, applicationName);
  await client.connect();
  try {
    return await fn(client);
  } finally {
    await client.end().catch(() => {});
  }
}

export async function dbIdentity(client) {
  const { rows } = await client.query(
    `select current_database() as database,
            current_user as "user",
            inet_server_addr()::text as host,
            inet_server_port() as port,
            current_setting('server_version') as version`,
  );
  return rows[0];
}

export async function writeProbe(client) {
  await client.query("begin");
  try {
    await client.query("create temp table _lt_write_probe (id integer, note text) on commit drop");
    await client.query("insert into _lt_write_probe (id, note) values (1, 'preflight')");
    const { rows } = await client.query("select count(*)::int as n from _lt_write_probe");
    await client.query("rollback");
    return rows[0].n === 1;
  } catch (error) {
    await client.query("rollback").catch(() => {});
    throw error;
  }
}

export async function extensionInfo(client) {
  const installed = await client.query(
    "select count(*)::int as n from pg_extension where extname = 'pg_stat_statements'",
  );
  if (!installed.rows[0].n) {
    return { available: false, reason: "extension not installed (needs shared_preload_libraries + PG restart)" };
  }
  try {
    const { rows } = await client.query("select count(*)::int as n from pg_stat_statements");
    return { available: true, statements: rows[0].n };
  } catch (error) {
    return { available: false, reason: error.message };
  }
}

export async function tableExists(client, table) {
  const { rows } = await client.query("select to_regclass($1) is not null as present", [`public.${table}`]);
  return rows[0].present;
}

// Counts fixtures left behind by previous runs (all suite fixtures are lt*).
// Column names differ per table, so every probe is individually guarded.
export async function leftoverFixtures(client) {
  if (!(await tableExists(client, "users"))) {
    return { table: false, users: 0, customers: 0, documents: 0 };
  }
  const count = async (sql) => {
    try {
      const { rows } = await client.query(sql);
      return rows[0].n;
    } catch {
      return null;
    }
  };
  return {
    table: true,
    users: await count("select count(*)::int as n from users where username like 'lt%'"),
    customers: await count("select count(*)::int as n from customer_personal_information where full_name like 'lt%'"),
    documents: await count("select count(*)::int as n from portal_documents where title like 'lt%'"),
  };
}
