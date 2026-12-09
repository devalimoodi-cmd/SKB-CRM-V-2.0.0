#!/usr/bin/env node
// ============================================================
// setup/seed-portal.mjs
// Seeds dataset S fixtures for ONE run tag (docs/load-tests/LOAD-TEST-PLAN.md §5).
// ------------------------------------------------------------
// Creates, all prefixed with lt<runTag>_ :
//   · staff fixtures      (roles.json → staff)
//   · negative fixtures   (roles.json → negatives)
//   · ownership pair A/B  (roles.json → ownership)
//   · 120 portal users, each with customer file, unit/hall/flock/placement,
//     30 weekly rows, 3 visit reports and 2 private documents
//
// Safety: refuses to run unless lib/guards.mjs accepts the target, and only ever
// touches rows whose name carries this run's tag. Re-running with the same
// RUN_TAG is idempotent (ON CONFLICT / NOT EXISTS).
//
// Usage:
//   node tools/load-tests/setup/seed-portal.mjs
//   node tools/load-tests/setup/seed-portal.mjs --dataset S --dry-run
//   node tools/load-tests/setup/seed-portal.mjs --with-documents=0
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { loadEnv, runDir, requireFromBackend } from "../lib/env.mjs";
import { assertSafeTarget, tagged } from "../lib/guards.mjs";
import { withPg } from "../lib/pg.mjs";

const argv = process.argv.slice(2);
const has = (name) => argv.includes(name);
const valueOf = (name, fallback) => {
  const hit = argv.find((item) => item.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : fallback;
};

const DRY_RUN = has("--dry-run");
const WITH_DOCUMENTS = valueOf("--with-documents", "1") !== "0";
const PASSWORD = process.env.LOADTEST_PASSWORD || "LoadTest!123";
const HASH_ROUNDS = 10;

const env = loadEnv();
// runTag = yyyymmdd-hhmmss → last 6 digits are unique per run second.
const TAG_DIGITS = env.runTag.replace(/[^0-9]/g, "").slice(8);

const bcrypt = requireFromBackend("bcryptjs");
const passwordHash = bcrypt.hashSync(PASSWORD, HASH_ROUNDS);

const profiles = JSON.parse(fs.readFileSync(path.join(env.paths.loadtest, "config", "profiles.json"), "utf8"));
const roles = JSON.parse(fs.readFileSync(path.join(env.paths.loadtest, "config", "roles.json"), "utf8"));

const datasetId = valueOf("--dataset", profiles.defaultDataset);
const dataset = profiles.datasets[datasetId];
if (!dataset) throw new Error(`Unknown dataset "${datasetId}" (known: ${Object.keys(profiles.datasets).join(", ")})`);

const portalUsers = Number(valueOf("--portal-users", dataset.portalUsers));
const weeks = Number(valueOf("--weeks", dataset.weeksPerPortalUser));
const visits = Number(valueOf("--visits", dataset.visitsPerPortalUser));
const documents = Number(valueOf("--documents", dataset.documentsPerPortalUser));

// 10–12 digit unique mobiles: run second (6) + seq (3) with a distinct prefix per group.
const mobile = (prefix, seq) => `${prefix}${TAG_DIGITS}${String(seq).padStart(3, "0")}`;
const emailFor = (suffix) => `${tagged(env, suffix)}@loadtest.local`;

const stats = {};
const bump = (key, by = 1) => {
  stats[key] = (stats[key] || 0) + by;
};

function readCurrentRun() {
  const file = path.join(env.paths.runsDir, "current.json");
  if (!fs.existsSync(file)) throw new Error("no preflight run found — run setup/preflight.mjs first");
  const current = JSON.parse(fs.readFileSync(file, "utf8"));
  if (current.runId !== env.runTag) {
    throw new Error(
      `run tag mismatch: seeding "${env.runTag}" but preflight validated "${current.runId}" (re-run preflight)`,
    );
  }
  return current;
}

// Minimal but structurally valid PDF — enough for download endpoints to stream.
const PDF_BYTES = Buffer.from(
  "%PDF-1.4\n1 0 obj<</Type/Catalog/Pages 2 0 R>>endobj\n" +
    "2 0 obj<</Type/Pages/Kids[3 0 R]/Count 1>>endobj\n" +
    "3 0 obj<</Type/Page/Parent 2 0 R/MediaBox[0 0 200 200]>>endobj\n" +
    "trailer<</Root 1 0 R>>\n%%EOF\n",
  "utf8",
);

async function pickCustomerTypeId(q) {
  const existing = await q(
    "select id from customer_types where active = true order by sort_order nulls last, id limit 1",
  );
  if (existing.rows[0]) return existing.rows[0].id;
  const created = await q(
    `insert into customer_types (name, description, sort_order, active, created_at, updated_at)
     values ('گوشتی', 'پرورش مرغ گوشتی', 1, true, now(), now())
     on conflict (name) do update set active = true
     returning id`,
  );
  return created.rows[0].id;
}

async function getOrCreate(q, table, name, extra = {}) {
  const columns = Object.keys(extra);
  const found = await q(`select id from ${table} where name = $1 limit 1`, [name]);
  if (found.rows[0]) return found.rows[0].id;

  const allColumns = ["name", ...columns];
  const placeholders = allColumns.map((_, index) => `$${index + 1}`).join(", ");
  const values = [name, ...columns.map((key) => extra[key])];
  const inserted = await q(
    `insert into ${table} (${allColumns.map((c) => `"${c}"`).join(", ")}, active, created_at, updated_at)
     values (${placeholders}, true, now(), now())
     returning id`,
    values,
  );
  if (inserted.rows[0]) return inserted.rows[0].id;

  const retry = await q(`select id from ${table} where name = $1 limit 1`, [name]);
  if (!retry.rows[0]) throw new Error(`could not create or find ${table}: ${name}`);
  return retry.rows[0].id;
}

async function ensureCustomer(q, { suffix, fullName, seq, customerTypeId, startCode }) {
  const email = emailFor(suffix);
  const existing = await q("select id from customer_personal_information where email = $1", [email]);
  if (existing.rows[0]) {
    bump("customers.reused");
    return { id: existing.rows[0].id, email };
  }
  const inserted = await q(
    `insert into customer_personal_information
       (full_name, email, mobile_number, date_of_birth, active, status,
        customer_code, customer_type_id, created_at, updated_at)
     values ($1, $2, $3, date '2000-01-01', true, 'active', $4, $5, now(), now())
     returning id`,
    [fullName, email, mobile("7", seq), startCode + seq, customerTypeId],
  );
  bump("customers.created");
  return { id: inserted.rows[0].id, email };
}

async function ensureUser(q, { suffix, role, status = "active", customerId = null, seq, firstName }) {
  const username = tagged(env, suffix);
  const inserted = await q(
    `insert into users
       (first_name, last_name, username, email, password, mobile_number,
        role, status, customer_id, "isActive", created_at, updated_at)
     values ($1, 'loadtest', $2, $3, $4, $5, $6, $7, $8, true, now(), now())
     on conflict (username) do update
        set password = excluded.password,
            role = excluded.role,
            status = excluded.status,
            customer_id = excluded.customer_id,
            "isActive" = true,
            updated_at = now()
     returning id`,
    [firstName, username, emailFor(suffix), passwordHash, mobile("6", seq), role, status, customerId],
  );
  bump(`users.${role}${status === "active" ? "" : `.${status}`}`);
  return inserted.rows[0].id;
}

// ============================================================
// main
// ============================================================
async function main() {
  assertSafeTarget(env);
  const current = readCurrentRun();

  console.log("");
  console.log(`SKB-CRM 2.0.0 — seed dataset ${datasetId}`);
  console.log(`  run tag  : ${env.runTag}`);
  console.log(`  database : ${env.db.name}@${env.db.host}:${env.db.port}`);
  console.log(`  manifest : ${current.manifest}`);
  console.log(`  plan     : ${portalUsers} portal users · ${weeks} weeks · ${visits} visits · ${documents} docs`);
  if (DRY_RUN) console.log("  DRY RUN  : transaction rolled back, no files written");
  console.log("");

  const documentPlan = [];
  const fixtures = { staff: [], negatives: [], ownership: {}, portalUsers: [] };

  await withPg(
    env,
    async (client) => {
      const q = (text, params) => client.query(text, params);
      await q("begin");
      try {
        const customerTypeId = await pickCustomerTypeId(q);
        const codeRow = await q(
          "select coalesce(max(customer_code), 999) + 1 as next from customer_personal_information",
        );
        let nextCode = Number(codeRow.rows[0].next);
        let seq = 0;
        const nextSeq = () => ++seq;

        // ---------- 1. staff fixtures ----------
        for (const member of roles.staff) {
          const userId = await ensureUser(q, {
            suffix: member.suffix,
            firstName: member.suffix,
            role: member.role,
            status: "active",
            customerId: null,
            seq: nextSeq(),
          });
          fixtures.staff.push({
            suffix: member.suffix,
            role: member.role,
            label: member.label,
            username: tagged(env, member.suffix),
            userId,
          });
        }
        console.log(`  [staff] ${fixtures.staff.length} accounts`);

        // ---------- 2. negative fixtures ----------
        for (const negative of roles.negatives) {
          let customerId = null;
          if (negative.customerLink === "self") {
            const customer = await ensureCustomer(q, {
              suffix: negative.suffix,
              fullName: `${tagged(env, negative.suffix)} customer`,
              seq: nextSeq(),
              customerTypeId,
              startCode: nextCode,
            });
            nextCode += 1;
            customerId = customer.id;
          }
          const userId = await ensureUser(q, {
            suffix: negative.suffix,
            firstName: negative.suffix,
            role: negative.role,
            status: negative.status || "active",
            customerId,
            seq: nextSeq(),
          });
          fixtures.negatives.push({
            suffix: negative.suffix,
            role: negative.role,
            status: negative.status || "active",
            customerId,
            username: tagged(env, negative.suffix),
            userId,
            expect: negative.expect,
          });
        }
        console.log(`  [negatives] ${fixtures.negatives.length} accounts`);

        // ---------- 3. ownership pair (cross-tenant check) ----------
        const pair = [];
        for (const key of ["pairA", "pairB"]) {
          const suffix = key === "pairA" ? "pa" : "pb";
          const customer = await ensureCustomer(q, {
            suffix,
            fullName: `${tagged(env, suffix)} ${key}`,
            seq: nextSeq(),
            customerTypeId,
            startCode: nextCode,
          });
          nextCode += 1;
          const userId = await ensureUser(q, {
            suffix,
            firstName: key,
            role: "customer",
            status: "active",
            customerId: customer.id,
            seq: nextSeq(),
          });
          pair.push({ key, customerId: customer.id, userId, username: tagged(env, suffix) });
        }
        fixtures.ownership = {
          pairA: pair[0],
          pairB: pair[1],
          expectStatus: roles.ownership.expectStatus,
        };
        console.log("  [ownership] pairA + pairB");

        // ---------- 4. portal users (dataset S = 120) ----------
        const portalPrefix = tagged(env, "c");
        for (let index = 1; index <= portalUsers; index += 1) {
          const suffix = `c${String(index).padStart(4, "0")}`;
          const customer = await ensureCustomer(q, {
            suffix,
            fullName: `${tagged(env, suffix)} portal`,
            seq: nextSeq(),
            customerTypeId,
            startCode: nextCode,
          });
          nextCode += 1;
          const userId = await ensureUser(q, {
            suffix,
            firstName: suffix,
            role: "customer",
            status: "active",
            customerId: customer.id,
            seq: nextSeq(),
          });
          fixtures.portalUsers.push({ index, customerId: customer.id, userId, username: tagged(env, suffix) });
        }
        console.log(`  [portal] ${fixtures.portalUsers.length} users with unique customer links`);

        // ---------- 5. farm hierarchy + weekly history (set-based) ----------
        const units = await q(
          `insert into units
             (customer_personal_information_id, unit_name, hall_count, capacity,
              is_active, created_at, updated_at)
           select c.id, $1 || ' Unit ' || c.id, 1, 10000, true, now(), now()
           from customer_personal_information c
           where left(c.email, length($1)) = $1
             and not exists (select 1 from units u where u.customer_personal_information_id = c.id)`,
          [portalPrefix],
        );
        bump("units.created", units.rowCount);

        const halls = await q(
          `insert into halls
             (customer_id, unit_id, hall_name, hall_number, hall_order,
              nominal_capacity, is_active, created_at, updated_at)
           select u.customer_personal_information_id, u.id, $1 || ' Hall ' || u.id,
                  'H1', 1, 10000, true, now(), now()
           from units u
           join customer_personal_information c on c.id = u.customer_personal_information_id
           where left(c.email, length($1)) = $1
             and not exists (select 1 from halls h where h.unit_id = u.id)`,
          [portalPrefix],
        );
        bump("halls.created", halls.rowCount);

        const flocks = await q(
          `insert into flocks
             (customer_id, unit_id, flock_number, placement_date, status, created_at, updated_at)
           select u.customer_personal_information_id, u.id, 1, current_date - 70, 'active', now(), now()
           from units u
           join customer_personal_information c on c.id = u.customer_personal_information_id
           where left(c.email, length($1)) = $1
             and not exists (select 1 from flocks f where f.unit_id = u.id)`,
          [portalPrefix],
        );
        bump("flocks.created", flocks.rowCount);

        const chickSourceId = await getOrCreate(q, "chick_sources", "LoadTest Hatchery");
        const breedId = await getOrCreate(q, "chicken_breeds", "LoadTest Breed", { code: "LOADTEST" });

        const placements = await q(
          `insert into chick_placements
             (customer_id, unit_id, hall_id, flock_id, placement_date, flock_number,
              chick_source_id, breed_id, total_chicks_count, is_active, created_at, updated_at)
           select f.customer_id, f.unit_id, h.id, f.id, f.placement_date, f.flock_number,
                  $2, $3, 10000, true, now(), now()
           from flocks f
           join halls h on h.customer_id = f.customer_id and h.unit_id = f.unit_id
           join customer_personal_information c on c.id = f.customer_id
           where left(c.email, length($1)) = $1
             and not exists (select 1 from chick_placements p where p.flock_id = f.id)`,
          [portalPrefix, chickSourceId, breedId],
        );
        bump("chickPlacements.created", placements.rowCount);

        const weekly = await q(
          `insert into weekly_management
             (customer_id, unit_id, hall_id, chick_placement_id,
              week_start_date, week_end_date, week_number, flock_age_days,
              weekly_feed_intake, weekly_weight, weekly_mortality,
              blackout_hours, status, is_active, created_at, updated_at)
           select p.customer_id, p.unit_id, p.hall_id, p.id,
                  p.placement_date + ((w - 1) * 7),
                  p.placement_date + ((w * 7) - 1),
                  w, w * 7, 1000 + w * 10, 200 + w * 100, w, 0,
                  'active', true, now(), now()
           from chick_placements p
           join customer_personal_information c on c.id = p.customer_id
           cross join generate_series(1, $2::int) as w
           where left(c.email, length($1)) = $1
             and not exists (
               select 1 from weekly_management m
                where m.chick_placement_id = p.id and m.week_number = w
             )`,
          [portalPrefix, weeks],
        );
        bump("weeklyManagement.created", weekly.rowCount);

        const visitMarker = tagged(env, "visit");
        const visitRows = await q(
          `insert into visit_reports
             (customer_id, unit_id, visit_date, report_text, status, created_by, created_at, updated_at)
           select c.id, u.id, current_date - (v * 7), $2 || ' ' || v, 'unread', null, now(), now()
           from customer_personal_information c
           join units u on u.customer_personal_information_id = c.id
           cross join generate_series(1, $3::int) as v
           where left(c.email, length($1)) = $1
             and not exists (
               select 1 from visit_reports vr
                where vr.customer_id = c.id and vr.report_text like $2 || '%'
             )`,
          [portalPrefix, visitMarker, visits],
        );
        bump("visitReports.created", visitRows.rowCount);

        // ---------- 5b. ownership pair farm (neg7 needs a real row to protect) ----------
        // pairA/pairB only exist as customer+user rows, so the cross-tenant case
        // (§6.2 case 7) had nothing to read. One unit/hall/flock/placement/weekly
        // per pair member gives the ownership probe a real target.
        for (const member of [fixtures.ownership.pairA, fixtures.ownership.pairB]) {
          const pairUnit = await q(
            `insert into units
               (customer_personal_information_id, unit_name, hall_count, capacity,
                is_active, created_at, updated_at)
             select $1::int, $2::varchar, 1, 1000, true, now(), now()
              where not exists (
                select 1 from units u where u.customer_personal_information_id = $1::int
              )
             returning id`,
            [member.customerId, `${tagged(env, member.key)} unit`],
          );
          const unitId =
            pairUnit.rows[0]?.id ??
            (
              await q(
                "select id from units where customer_personal_information_id = $1::int order by id limit 1",
                [member.customerId],
              )
            ).rows[0]?.id;
          if (!unitId) throw new Error(`ownership farm: no unit for customer ${member.customerId}`);

          const pairHall = await q(
            `insert into halls
               (customer_id, unit_id, hall_name, hall_number, hall_order,
                nominal_capacity, is_active, created_at, updated_at)
             select $1::int, $2::int, $3::varchar, 'H1', 1, 1000, true, now(), now()
              where not exists (select 1 from halls h where h.unit_id = $2::int)
             returning id`,
            [member.customerId, unitId, `${tagged(env, member.key)} hall`],
          );
          const hallId =
            pairHall.rows[0]?.id ??
            (await q("select id from halls where unit_id = $1::int order by id limit 1", [unitId])).rows[0]?.id;

          const pairFlock = await q(
            `insert into flocks
               (customer_id, unit_id, flock_number, placement_date, status, created_at, updated_at)
             select $1::int, $2::int, 1, current_date - 70, 'active', now(), now()
              where not exists (select 1 from flocks f where f.unit_id = $2::int)
             returning id`,
            [member.customerId, unitId],
          );
          const flockId =
            pairFlock.rows[0]?.id ??
            (await q("select id from flocks where unit_id = $1::int order by id limit 1", [unitId])).rows[0]?.id;

          const pairPlacement = await q(
            `insert into chick_placements
               (customer_id, unit_id, hall_id, flock_id, placement_date, flock_number,
                chick_source_id, breed_id, total_chicks_count, is_active, created_at, updated_at)
             select $1::int, $2::int, $3::int, $4::int, current_date - 70, 1,
                    $5::int, $6::int, 1000, true, now(), now()
              where not exists (select 1 from chick_placements p where p.flock_id = $4::int)
             returning id`,
            [member.customerId, unitId, hallId, flockId, chickSourceId, breedId],
          );
          const placementId =
            pairPlacement.rows[0]?.id ??
            (
              await q("select id from chick_placements where flock_id = $1::int order by id limit 1", [flockId])
            ).rows[0]?.id;

          const pairWeekly = await q(
            `insert into weekly_management
               (customer_id, unit_id, hall_id, chick_placement_id,
                week_start_date, week_end_date, week_number, flock_age_days,
                weekly_feed_intake, weekly_weight, weekly_mortality,
                blackout_hours, status, is_active, created_at, updated_at)
             select $1::int, $2::int, $3::int, $4::int,
                    current_date - 7, current_date, 1, 7, 1010, 300, 1, 0,
                    'active', true, now(), now()
              where not exists (
                select 1 from weekly_management w where w.chick_placement_id = $4::int
              )
             returning id`,
            [member.customerId, unitId, hallId, placementId],
          );
          bump("pairFarm.created", (pairUnit.rowCount || 0) + (pairWeekly.rowCount || 0));
        }

        // ---------- 6. private documents (real files, decision D6) ----------
        if (WITH_DOCUMENTS && documents > 0 && !DRY_RUN) {
          const customers = await q(
            `select c.id
               from customer_personal_information c
              where left(c.email, length($1)) = $1
              order by c.id`,
            [portalPrefix],
          );
          for (const row of customers.rows) {
            const dir = path.join(env.paths.privateDir, `customer_${row.id}`);
            fs.mkdirSync(dir, { recursive: true });
            for (let n = 1; n <= documents; n += 1) {
              const fileName = `${tagged(env, "doc")}_${row.id}_${n}.pdf`;
              const relativePath = `customer_${row.id}/${fileName}`;
              const inserted = await q(
                `insert into portal_documents
                   (customer_id, uploaded_by, title, kind, file_name, file_path,
                    file_size, mime_type, created_at, updated_at)
                 select $1::int, null, $2::varchar, 'other', $3::varchar, $4::varchar,
                        $5::int, 'application/pdf', now(), now()
                  where not exists (select 1 from portal_documents d where d.file_path = $4::varchar)
                 returning id`,
                [row.id, `${tagged(env, "doc")} ${n}`, fileName, relativePath, PDF_BYTES.length],
              );
              if (inserted.rowCount) {
                fs.writeFileSync(path.join(dir, fileName), PDF_BYTES);
                documentPlan.push(relativePath);
                bump("portalDocuments.created");
              }
            }
          }
        }

        if (DRY_RUN) {
          await q("rollback");
        } else {
          await q("commit");
        }
      } catch (error) {
        await q("rollback").catch(() => {});
        throw error;
      }
    },
    "seed-portal",
  );

  // ---------- 7. record the manifest (tracked artifact) ----------
  if (DRY_RUN) {
    console.log("");
    console.log("  dry run complete — nothing written (database rolled back, manifest untouched)");
    console.log("");
    return;
  }

  const manifestPath = path.join(env.paths.root, current.manifest);
  const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
  manifest.status = "seeded";
  manifest.dataset = dataset.id;
  manifest.seededAt = new Date().toISOString();
  manifest.fixtures = { ...fixtures, counts: stats };
  manifest.documents = documentPlan;
  manifest.steps = {
    ...(manifest.steps || {}),
    seedPortal: {
      ok: true,
      seededAt: manifest.seededAt,
      dataset: dataset.id,
      portalUsers: portalUsers,
      weeks,
      visits,
      documents,
      counts: stats,
    },
  };
  fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");

  // Credentials stay out of tracked artifacts; they live in the ignored run dir.
  const localFile = path.join(runDir(env), "fixtures.json");
  fs.mkdirSync(runDir(env), { recursive: true });
  fs.writeFileSync(
    localFile,
    `${JSON.stringify({ runId: env.runTag, password: PASSWORD, ...fixtures, documents: documentPlan }, null, 2)}\n`,
    "utf8",
  );

  console.log("");
  console.log("  summary:");
  for (const [key, value] of Object.entries(stats)) {
    console.log(`    ${key.padEnd(26)} ${value}`);
  }
  console.log(`    ${"documents.written".padEnd(26)} ${documentPlan.length}`);
  console.log("");
  console.log(`  manifest : ${current.manifest}`);
  console.log(`  fixtures : ${path.relative(env.paths.root, localFile)}`);
  console.log("");
}

main().catch((error) => {
  console.error(`[seed-portal] ${error.message}`);
  process.exitCode = 1;
});
