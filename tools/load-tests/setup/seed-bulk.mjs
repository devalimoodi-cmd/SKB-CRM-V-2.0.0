#!/usr/bin/env node
// ============================================================
// seed-bulk.mjs
// Add synthetic bulk data to SKB-CRM-loadtest only.
//
// Usage:
//   node tools/load-tests/setup/seed-bulk.mjs --customers=10000 --weeks=10
//   node tools/load-tests/setup/seed-bulk.mjs --count=100000 --weeks=10   (--count = --customers)
//
// Customer IDs are explicit and contiguous: 1000001 .. 1000000+N.
// That makes pgbench ranges deterministic. Counts are recorded in the run's
// manifest.json so verify-fixtures.mjs and analysis can prove the dataset size.
// ============================================================
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { datasetName } from "../lib/manifest.mjs";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..", "..");
const backend = path.join(root, "Backend");
const requireFromBackend = createRequire(path.join(backend, "package.json"));

requireFromBackend("dotenv").config({
  path: path.join(backend, ".env"),
  quiet: true,
});

const { Client } = requireFromBackend("pg");

const argv = process.argv.slice(2);
const valueOf = (name, fallback) => {
  const hit = argv.find((item) => item.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : fallback;
};

const customers = Math.max(1, Number(valueOf("--customers", valueOf("--count", "10000"))));
const weeks = Math.max(1, Math.min(52, Number(valueOf("--weeks", "10"))));
const startId = 1000000;

const host = process.env.DB_HOST || "localhost";
const port = Number(process.env.DB_PORT || 5432);
const user = process.env.DB_USER || "postgres";
const password = String(process.env.DB_PASSWORD || "").replace(/"/g, "");
const testDb = process.env.LOAD_TEST_DB || "SKB-CRM-loadtest";

if (!/loadtest/i.test(testDb)) {
  console.error(`Refusing non-loadtest DB: ${testDb}`);
  process.exit(1);
}

const main = async () => {
  const db = new Client({ host, port, user, password, database: testDb });
  await db.connect();
  const q = async (sql, params = []) => (await db.query(sql, params)).rows;

  try {
    const source = await q(
      `SELECT id FROM chick_sources WHERE name = 'LoadTest Hatchery' LIMIT 1`,
    );
    const breed = await q(
      `SELECT id FROM chicken_breeds WHERE name = 'LoadTest Breed' LIMIT 1`,
    );
    if (!source[0] || !breed[0]) {
      throw new Error("Run bootstrap.mjs first (missing LoadTest dictionary rows).");
    }

    console.log(
      `[bulk] target=${testDb} customers=${customers} weeks=${weeks} weeklyRows=${customers * weeks}`,
    );

    await db.query("BEGIN");

    const ids =
      "SELECT id FROM customer_personal_information WHERE email LIKE 'bulk+%@example.test'";
    await q(`DELETE FROM weekly_management WHERE customer_id IN (${ids})`);
    await q(`DELETE FROM portal_requests WHERE customer_id IN (${ids})`);
    await q(`DELETE FROM chick_placements WHERE customer_id IN (${ids})`);
    await q(`DELETE FROM flocks WHERE customer_id IN (${ids})`);
    await q(`DELETE FROM halls WHERE customer_id IN (${ids})`);
    await q(`DELETE FROM units WHERE customer_personal_information_id IN (${ids})`);
    await q(
      `DELETE FROM customer_personal_information WHERE email LIKE 'bulk+%@example.test'`,
    );

    console.log("[bulk] inserting customers/units/halls/flocks/placements/weekly");
    await q(
      `WITH new_customers AS (
         INSERT INTO customer_personal_information
           (id, full_name, email, mobile_number, date_of_birth, active, status,
            customer_code, created_at, updated_at)
         SELECT $1::int + g,
                'Bulk Customer ' || g,
                'bulk+' || g || '@example.test',
                '09' || lpad((300000000 + g)::text, 9, '0'),
                DATE '2000-01-01', true, 'active', 2000000 + g, now(), now()
         FROM generate_series(1, $2::int) AS g
         RETURNING id
       ),
       new_units AS (
         INSERT INTO units
           (customer_personal_information_id, unit_name, hall_count, capacity,
            is_active, created_at, updated_at)
         SELECT id, 'Bulk Unit ' || id, 1, 10000, true, now(), now()
         FROM new_customers
         RETURNING id, customer_personal_information_id
       ),
       new_halls AS (
         INSERT INTO halls
           (customer_id, unit_id, hall_name, hall_number, hall_order,
            nominal_capacity, is_active, created_at, updated_at)
         SELECT customer_personal_information_id, id, 'Bulk Hall ' || id,
                'H1', 1, 10000, true, now(), now()
         FROM new_units
         RETURNING id, customer_id, unit_id
       ),
       new_flocks AS (
         INSERT INTO flocks
           (customer_id, unit_id, flock_number, placement_date, status,
            created_at, updated_at)
         SELECT customer_personal_information_id, id, 1,
                (current_date - 70), 'active', now(), now()
         FROM new_units
         RETURNING id, customer_id, unit_id, placement_date
       ),
       new_placements AS (
         INSERT INTO chick_placements
           (customer_id, unit_id, hall_id, flock_id, placement_date,
            flock_number, chick_source_id, breed_id, total_chicks_count,
            is_active, created_at, updated_at)
         SELECT f.customer_id, f.unit_id, h.id, f.id, f.placement_date,
                1, $3::int, $4::int, 10000, true, now(), now()
         FROM new_flocks f
         JOIN new_halls h
           ON h.customer_id = f.customer_id AND h.unit_id = f.unit_id
         RETURNING id, customer_id, unit_id, hall_id, placement_date
       )
       INSERT INTO weekly_management
         (customer_id, unit_id, hall_id, chick_placement_id,
          week_start_date, week_end_date, week_number, flock_age_days,
          weekly_feed_intake, weekly_weight, weekly_mortality,
          blackout_hours, status, is_active, created_at, updated_at)
       SELECT p.customer_id, p.unit_id, p.hall_id, p.id,
              p.placement_date + ((w - 1) * 7),
              p.placement_date + ((w * 7) - 1),
              w, w * 7, 1000 + w * 10, 200 + w * 100, w, 0,
              'active', true, now(), now()
       FROM new_placements p
       CROSS JOIN generate_series(1, $5::int) AS w`,
      [startId, customers, source[0].id, breed[0].id, weeks],
    );

    console.log("[bulk] inserting portal_requests");
    await q(
      `INSERT INTO portal_requests
         (customer_id, request_type, status, payload, created_at, updated_at)
       SELECT id, 'unit_create', 'pending', '{}'::jsonb,
              now() - ((id % 30) * interval '1 day'), now()
       FROM customer_personal_information
       WHERE email LIKE 'bulk+%@example.test'`,
    );

    await db.query("COMMIT");
    await db.query("ANALYZE");

    const summary = await q(
      `SELECT 'bulk_customers' AS item, count(*)::int AS total FROM customer_personal_information WHERE email LIKE 'bulk+%@example.test'
       UNION ALL SELECT 'bulk_placements', count(*)::int FROM chick_placements WHERE customer_id BETWEEN $1::int + 1 AND $1::int + $2::int
       UNION ALL SELECT 'bulk_weekly', count(*)::int FROM weekly_management WHERE customer_id BETWEEN $1::int + 1 AND $1::int + $2::int
       UNION ALL SELECT 'bulk_requests', count(*)::int FROM portal_requests WHERE customer_id BETWEEN $1::int + 1 AND $1::int + $2::int`,
      [startId, customers],
    );
    console.table(summary);
    console.log(`pgbench id range: ${startId + 1} .. ${startId + customers}`);

    // Record the dataset size next to the run that will be measured against it.
    const currentFile = path.join(root, "tools", "load-tests", ".run", "current.json");
    if (fs.existsSync(currentFile)) {
      const current = JSON.parse(fs.readFileSync(currentFile, "utf8"));
      const manifestPath = current.manifest ? path.join(root, current.manifest) : null;
      if (manifestPath && fs.existsSync(manifestPath)) {
        const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
        manifest.bulk = {
          seededAt: new Date().toISOString(),
          runId: current.runId,
          customers,
          weeks,
          idRange: [startId + 1, startId + customers],
          counts: Object.fromEntries(summary.map((row) => [row.item, row.total])),
          command: `node tools/load-tests/setup/seed-bulk.mjs --count ${customers} --weeks ${weeks}`,
        };
        const portalUsers = Number(manifest.steps?.seedPortal?.portalUsers) || 120;
        manifest.dataset = datasetName(portalUsers, customers);
        manifest.steps = {
          ...(manifest.steps || {}),
          seedBulk: {
            ok: true,
            seededAt: manifest.bulk.seededAt,
            customers,
            weeks,
            idRange: manifest.bulk.idRange,
          },
        };
        fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
        console.log(`[bulk] recorded in ${current.manifest}`);
      }
    }
  } catch (error) {
    try {
      await db.query("ROLLBACK");
    } catch {
      /* ignore */
    }
    throw error;
  } finally {
    await db.end();
  }
};

main().catch((error) => {
  console.error(`BULK SEED FAILED: ${error.message}`);
  process.exit(1);
});
