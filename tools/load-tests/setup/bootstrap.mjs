#!/usr/bin/env node
// ============================================================
// bootstrap.mjs
// Build an ISOLATED load-test database:
//   1) create SKB-CRM-loadtest (guard: name must contain "loadtest")
//   2) take a SCHEMA-ONLY dump from the main DB
//   3) restore that schema into the test DB
//   4) seed synthetic customers/staff/farm/week rows
//   5) mark all migrations as applied (metadata only)
//
// It NEVER writes to the main database. The only main-DB access is
// pg_dump --schema-only (read-only).
//
// Usage (from repo root):
//   node tools/load-tests/setup/bootstrap.mjs --recreate
//   node tools/load-tests/setup/bootstrap.mjs --reuse
// ============================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { execFileSync } from "node:child_process";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..", "..");
const backend = path.join(root, "Backend");
const requireFromBackend = createRequire(path.join(backend, "package.json"));

requireFromBackend("dotenv").config({
  path: path.join(backend, ".env"),
  quiet: true,
});

const { Client } = requireFromBackend("pg");
const bcrypt = requireFromBackend("bcryptjs");

const argv = process.argv.slice(2);
const flag = (name) => argv.includes(name);
const valueOf = (name, fallback) => {
  const hit = argv.find((item) => item.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : fallback;
};

const recreate = flag("--recreate");
const reuse = flag("--reuse");
if (recreate && reuse) {
  console.error("Use either --recreate or --reuse, not both.");
  process.exit(1);
}

const host = process.env.DB_HOST || "localhost";
const port = Number(process.env.DB_PORT || 5432);
const user = process.env.DB_USER || "postgres";
const password = String(process.env.DB_PASSWORD || "").replace(/"/g, "");
const sourceDb = process.env.DB_NAME || "SKB-CRM";
const testDb = valueOf("--db", process.env.LOAD_TEST_DB || "SKB-CRM-loadtest");

if (!/^[A-Za-z0-9_-]+$/.test(testDb) || !/loadtest/i.test(testDb)) {
  console.error(`Refusing unsafe test DB name: "${testDb}" (must contain "loadtest").`);
  process.exit(1);
}
if (testDb === sourceDb) {
  console.error("Test DB must not be the main DB.");
  process.exit(1);
}

const schemaFile = path.join(root, "tools", "load-tests", "schema-current.sql");
const restoreFile = path.join(root, "tools", "load-tests", "schema-current.restore.sql");
const pgDump =
  process.env.PG_DUMP_PATH || "C:\\Program Files\\PostgreSQL\\18\\bin\\pg_dump.exe";
const psql =
  process.env.PG_PSQL_PATH || "C:\\Program Files\\PostgreSQL\\18\\bin\\psql.exe";

const quoteIdent = (value) => `"${String(value).replace(/"/g, '""')}"`;

const runPg = (bin, args) => {
  try {
    return execFileSync(bin, args, {
      env: { ...process.env, PGPASSWORD: password },
      encoding: "utf8",
      maxBuffer: 1024 * 1024 * 1024,
      stdio: ["ignore", "pipe", "pipe"],
    });
  } catch (error) {
    const detail = String(error.stderr || error.stdout || error.message || error);
    throw new Error(`${path.basename(bin)} failed:\n${detail.slice(-5000)}`);
  }
};

const createOrReuseDatabase = async () => {
  const admin = new Client({ host, port, user, password, database: "postgres" });
  await admin.connect();
  try {
    const found = await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [
      testDb,
    ]);
    const exists = found.rowCount > 0;

    if (exists && !recreate && !reuse) {
      throw new Error(
        `Database "${testDb}" already exists. Use --reuse or --recreate explicitly.`,
      );
    }

    if (exists && recreate) {
      await admin.query(
        "SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()",
        [testDb],
      );
      await admin.query(`DROP DATABASE ${quoteIdent(testDb)}`);
      console.log(`[db] dropped existing ${testDb}`);
    }

    const stillExists =
      exists && !recreate
        ? true
        : (await admin.query("SELECT 1 FROM pg_database WHERE datname = $1", [testDb]))
            .rowCount > 0;

    if (!stillExists) {
      await admin.query(`CREATE DATABASE ${quoteIdent(testDb)} TEMPLATE template0`);
      console.log(`[db] created ${testDb}`);
    } else {
      console.log(`[db] reusing ${testDb}`);
    }
  } finally {
    await admin.end();
  }
};

const dumpAndRestoreSchema = () => {
  console.log(`[schema] dumping ${sourceDb} (schema only, no data)`);
  runPg(pgDump, [
    "-h", host,
    "-p", String(port),
    "-U", user,
    "-d", sourceDb,
    "--schema-only",
    "--no-owner",
    "--no-privileges",
    "-f", schemaFile,
  ]);

  // A schema-only dump can contain "CREATE SCHEMA public;" while a fresh
  // database already has that schema. Remove only that statement; every
  // table/index/constraint stays intact.
  const raw = fs.readFileSync(schemaFile, "utf8");
  const filtered = raw
    .split(/\r?\n/)
    .filter((line) => !/^\s*CREATE\s+SCHEMA\s+(?:"?public"?)\s*;\s*$/i.test(line))
    .join("\n");
  fs.writeFileSync(restoreFile, filtered, "utf8");

  console.log(`[schema] restoring into ${testDb}`);
  runPg(psql, [
    "-h", host,
    "-p", String(port),
    "-U", user,
    "-d", testDb,
    "-w",
    "-v", "ON_ERROR_STOP=1",
    "-f", restoreFile,
  ]);
};

const seed = async () => {
  const db = new Client({ host, port, user, password, database: testDb });
  await db.connect();

  const q = async (sql, params = []) => (await db.query(sql, params)).rows;
  const hasTable = async (name) =>
    Boolean((await q("SELECT to_regclass($1::text) AS t", [`public.${name}`]))[0]?.t);

  try {
    await db.query("BEGIN");

    const loadEmails = "load+%@example.test";
    const loadCustomerIds =
      "SELECT id FROM customer_personal_information WHERE email LIKE 'load+%@example.test'";

    // Remove a previous synthetic seed (safe only for these load-test emails).
    if (await hasTable("weekly_diseases")) {
      await q(`DELETE FROM weekly_diseases WHERE weekly_management_id IN (SELECT id FROM weekly_management WHERE customer_id IN (${loadCustomerIds}))`);
    }
    if (await hasTable("weekly_vaccines")) {
      await q(`DELETE FROM weekly_vaccines WHERE weekly_management_id IN (SELECT id FROM weekly_management WHERE customer_id IN (${loadCustomerIds}))`);
    }
    if (await hasTable("weekly_medicines")) {
      await q(`DELETE FROM weekly_medicines WHERE weekly_management_id IN (SELECT id FROM weekly_management WHERE customer_id IN (${loadCustomerIds}))`);
    }
    if (await hasTable("weekly_feeds")) {
      await q(`DELETE FROM weekly_feeds WHERE weekly_management_id IN (SELECT id FROM weekly_management WHERE customer_id IN (${loadCustomerIds}))`);
    }
    if (await hasTable("weekly_suggestions")) {
      await q(`DELETE FROM weekly_suggestions WHERE weekly_management_id IN (SELECT id FROM weekly_management WHERE customer_id IN (${loadCustomerIds}))`);
    }
    if (await hasTable("weekly_management")) {
      await q(`DELETE FROM weekly_management WHERE customer_id IN (${loadCustomerIds})`);
    }
    if (await hasTable("chick_placements")) {
      await q(`DELETE FROM chick_placements WHERE customer_id IN (${loadCustomerIds})`);
    }
    if (await hasTable("flocks")) {
      await q(`DELETE FROM flocks WHERE customer_id IN (${loadCustomerIds})`);
    }
    if (await hasTable("halls")) {
      await q(`DELETE FROM halls WHERE customer_id IN (${loadCustomerIds})`);
    }
    if (await hasTable("units")) {
      await q(`DELETE FROM units WHERE customer_personal_information_id IN (${loadCustomerIds})`);
    }
    if (await hasTable("user_sessions")) {
      await q("DELETE FROM user_sessions WHERE user_id IN (SELECT id FROM users WHERE username LIKE 'load%')");
    }
    if (await hasTable("activity_logs")) {
      await q("DELETE FROM activity_logs WHERE user_id IN (SELECT id FROM users WHERE username LIKE 'load%')");
    }
    if (await hasTable("users")) {
      await q("DELETE FROM users WHERE username LIKE 'load%'");
    }
    await q(`DELETE FROM customer_personal_information WHERE email LIKE $1::text`, [loadEmails]);
    // Keep the LoadTest dictionary rows: bulk placements reference them.

    // Dictionaries required by chick_placements (NOT NULL FKs).
    const getOrCreate = async (table, name) => {
      const inserted = await q(
        `INSERT INTO ${table} (name, active, created_at, updated_at)
         SELECT $1::varchar(100), true, now(), now()
         WHERE NOT EXISTS (SELECT 1 FROM ${table} WHERE name = $1::varchar(100))
         RETURNING id`,
        [name],
      );
      if (inserted[0]) return inserted[0].id;
      const found = await q(`SELECT id FROM ${table} WHERE name = $1 LIMIT 1`, [name]);
      if (!found[0]) throw new Error(`Could not create/lookup ${table}: ${name}`);
      return found[0].id;
    };

    const chickSourceId = await getOrCreate("chick_sources", "LoadTest Hatchery");

    // chicken_breeds.code is NOT NULL in the current schema.
    const getOrCreateBreed = async (name, code) => {
      const inserted = await q(
        `INSERT INTO chicken_breeds (name, code, active, created_at, updated_at)
         SELECT $1::varchar(100), $2::varchar(50), true, now(), now()
         WHERE NOT EXISTS (SELECT 1 FROM chicken_breeds WHERE name = $1::varchar(100))
         RETURNING id`,
        [name, code],
      );
      if (inserted[0]) return inserted[0].id;
      const found = await q(
        `SELECT id FROM chicken_breeds WHERE name = $1::varchar(100) LIMIT 1`,
        [name],
      );
      if (!found[0]) throw new Error(`Could not create/lookup chicken_breeds: ${name}`);
      return found[0].id;
    };

    const breedId = await getOrCreateBreed("LoadTest Breed", "LOADTEST");

    // No welcome SMS in the test DB.
    await q(
      `UPDATE app_settings SET value = 'false', updated_at = now() WHERE key = 'auto_welcome_sms'`,
    );
    await q(
      `INSERT INTO app_settings (key, value, created_at, updated_at)
       SELECT 'auto_welcome_sms', 'false', now(), now()
       WHERE NOT EXISTS (SELECT 1 FROM app_settings WHERE key = 'auto_welcome_sms')`,
    );

    // Default dictionary rows that normally live as migration seed data.
    await q(
      `INSERT INTO customer_types (name, description, sort_order, active, created_at, updated_at)
       VALUES
         ('گوشتی', 'پرورش مرغ گوشتی', 1, true, now(), now()),
         ('تخم‌گذار', 'پرورش مرغ تخم‌گذار', 2, true, now(), now()),
         ('مرغ مادر', 'پرورش مرغ مادر', 3, true, now(), now()),
         ('سایر', 'سایر انواع پرورش', 4, true, now(), now())
       ON CONFLICT (name) DO NOTHING`,
    );

    console.log("[seed] customers");
    await q(
      `INSERT INTO customer_personal_information
         (full_name, email, mobile_number, date_of_birth, active, status,
          customer_code, created_at, updated_at)
       SELECT 'Load Customer ' || g,
              'load+' || g || '@example.test',
              '09' || lpad((100000000 + g)::text, 9, '0'),
              DATE '2000-01-01', true, 'active', 1000 + g, now(), now()
       FROM generate_series(1, $1::int) AS g`,
      [40],
    );

    const passwordHash = bcrypt.hashSync("LoadTest!123", 10);
    console.log("[seed] users");
    await q(
      `INSERT INTO users
         (first_name, last_name, username, email, password, mobile_number,
          role, status, customer_id, "isActive", created_at, updated_at)
       SELECT 'Load', 'Customer ' || c.id,
              'loadcust' || c.id,
              'loadcust' || c.id || '@example.test',
              $1,
              '09' || lpad((200000000 + c.id)::text, 9, '0'),
              'customer', 'active', c.id, true, now(), now()
       FROM customer_personal_information c
       WHERE c.email LIKE 'load+%@example.test'`,
      [passwordHash],
    );
    await q(
      `INSERT INTO users
         (first_name, last_name, username, email, password, mobile_number,
          role, status, customer_id, "isActive", created_at, updated_at)
       VALUES
         ('Load', 'Admin', 'loadadmin', 'loadadmin@example.test', $1,
          '09300000001', 'admin', 'active', NULL, true, now(), now()),
         ('Load', 'Expert', 'loadexpert', 'loadexpert@example.test', $1,
          '09300000002', 'expert', 'active', NULL, true, now(), now())
       ON CONFLICT (username) DO NOTHING`,
      [passwordHash],
    );

    console.log("[seed] farm hierarchy");
    await q(
      `INSERT INTO units
         (customer_personal_information_id, unit_name, hall_count, capacity,
          is_active, created_at, updated_at)
       SELECT c.id, 'Load Unit ' || c.id, 1, 10000, true, now(), now()
       FROM customer_personal_information c
       WHERE c.email LIKE 'load+%@example.test'`,
    );
    await q(
      `INSERT INTO halls
         (customer_id, unit_id, hall_name, hall_number, hall_order,
          nominal_capacity, is_active, created_at, updated_at)
       SELECT u.customer_personal_information_id, u.id, 'Load Hall ' || u.id,
              'H1', 1, 10000, true, now(), now()
       FROM units u
       WHERE u.unit_name LIKE 'Load Unit %'`,
    );
    await q(
      `INSERT INTO flocks
         (customer_id, unit_id, flock_number, placement_date, status,
          created_at, updated_at)
       SELECT u.customer_personal_information_id, u.id, 1,
              (current_date - 70), 'active', now(), now()
       FROM units u
       WHERE u.unit_name LIKE 'Load Unit %'`,
    );
    await q(
      `INSERT INTO chick_placements
         (customer_id, unit_id, hall_id, flock_id, placement_date,
          flock_number, chick_source_id, breed_id, total_chicks_count,
          is_active, created_at, updated_at)
       SELECT f.customer_id, f.unit_id, h.id, f.id, f.placement_date,
              f.flock_number, $1, $2, 10000, true, now(), now()
       FROM flocks f
       JOIN halls h ON h.customer_id = f.customer_id AND h.unit_id = f.unit_id
       WHERE f.customer_id IN (${loadCustomerIds})`,
      [chickSourceId, breedId],
    );

    console.log("[seed] weekly rows");
    await q(
      `INSERT INTO weekly_management
         (customer_id, unit_id, hall_id, chick_placement_id,
          week_start_date, week_end_date, week_number, flock_age_days,
          weekly_feed_intake, weekly_weight, weekly_mortality,
          blackout_hours, status, is_active, created_at, updated_at)
       SELECT p.customer_id, p.unit_id, p.hall_id, p.id,
              p.placement_date + ((w - 1) * 7),
              p.placement_date + ((w * 7) - 1),
              w, w * 7, 1000 + w * 10, 200 + w * 100, w, 0,
              'active', true, now(), now()
       FROM chick_placements p
       CROSS JOIN generate_series(1, 10) AS w
       WHERE p.customer_id IN (${loadCustomerIds})`,
    );

    // Mark every migration as applied so /api/server-status and db:verify are clean.
    const migrationNames = fs
      .readdirSync(path.join(backend, "migrations"))
      .filter((name) => name.endsWith(".js"))
      .sort();
    for (const name of migrationNames) {
      await q(
        `INSERT INTO "SequelizeMeta" (name) VALUES ($1::varchar(255)) ON CONFLICT (name) DO NOTHING`,
        [name],
      );
    }

    await db.query("COMMIT");
    await db.query("ANALYZE");

    const summary = await q(
      `SELECT 'customers' AS item, count(*)::int AS total FROM customer_personal_information WHERE email LIKE 'load+%@example.test'
       UNION ALL SELECT 'users', count(*)::int FROM users WHERE username LIKE 'load%'
       UNION ALL SELECT 'units', count(*)::int FROM units WHERE unit_name LIKE 'Load Unit %'
       UNION ALL SELECT 'halls', count(*)::int FROM halls WHERE hall_name LIKE 'Load Hall %'
       UNION ALL SELECT 'flocks', count(*)::int FROM flocks WHERE flock_number = 1 AND customer_id IN (${loadCustomerIds})
       UNION ALL SELECT 'placements', count(*)::int FROM chick_placements WHERE customer_id IN (${loadCustomerIds})
       UNION ALL SELECT 'weekly_rows', count(*)::int FROM weekly_management WHERE customer_id IN (${loadCustomerIds})
       UNION ALL SELECT 'migrations_marked', count(*)::int FROM "SequelizeMeta"`,
    );
    console.table(summary);

    console.log("");
    console.log("Test login (synthetic):");
    console.log("  customers: loadcust1 ... loadcust40 / LoadTest!123");
    console.log("  staff:     loadadmin, loadexpert / LoadTest!123");
    console.log("");
    console.log(`Ready: ${testDb}`);
  } catch (error) {
    try {
      await db.query("ROLLBACK");
    } catch {
      /* ignore rollback error */
    }
    throw error;
  } finally {
    await db.end();
  }
};

const main = async () => {
  console.log(`[config] host=${host} port=${port} user=${user}`);
  console.log(`[config] source=${sourceDb} test=${testDb}`);
  await createOrReuseDatabase();
  if (!reuse) {
    dumpAndRestoreSchema();
  } else {
    console.log("[schema] --reuse: keeping the existing schema");
  }
  await seed();
};

main().catch((error) => {
  console.error(`\nBOOTSTRAP FAILED: ${error.message}`);
  if (process.env.LOAD_TEST_DEBUG === "true") {
    console.error(error.stack);
  }
  process.exit(1);
});
