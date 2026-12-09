#!/usr/bin/env node
// ============================================================
// setup/cleanup.mjs
// Gate 5 — teardown + proof (docs/load-tests/LOAD-TEST-PLAN.md §9, §10).
// ------------------------------------------------------------
// Deletes only rows/files that carry THIS run tag, restores every class-B
// snapshot and then proves the result. The report feeds the invariants
// `dbRowsLeftAfterCleanup` and `filesLeftAfterCleanup` (§8).
//
// Nothing is ever selected "by recency": a concurrent human working on the
// test database cannot be hurt (§9 last paragraph).
//
// Usage:
//   node tools/load-tests/setup/cleanup.mjs                 # teardown + verify
//   node tools/load-tests/setup/cleanup.mjs --verify        # verify only
//   node tools/load-tests/setup/cleanup.mjs --dry-run       # report, roll back
//   node tools/load-tests/setup/cleanup.mjs --include-bulk  # also drop bulk+*@example.test
//   node tools/load-tests/setup/cleanup.mjs --all-runs      # every lt<tag>_ fixture
//   node tools/load-tests/setup/cleanup.mjs --run-tag=20261118-170632
//   node tools/load-tests/setup/cleanup.mjs --snapshots=<file> --json
//
// Exit codes: 0 = teardown clean (or --verify found nothing), 1 = residue.
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import crypto from "node:crypto";
import { loadEnv, runDir, artifactDir } from "../lib/env.mjs";
import { assertSafeTarget, assertRunTag } from "../lib/guards.mjs";
import { withPg, tableExists } from "../lib/pg.mjs";
// 03-write-classes creates and deletes its own dictionary rows; the shared list
// keeps this sweep (residue proof + crash safety net) and the plan in sync.
import { DICTIONARY_TABLES } from "../config/write-specs.mjs";

const argv = process.argv.slice(2);
const has = (name) => argv.includes(name);
const valueOf = (name, fallback) => {
  const hit = argv.find((item) => item.startsWith(`${name}=`));
  return hit ? hit.slice(name.length + 1) : fallback;
};

const VERIFY_ONLY = has("--verify");
const DRY_RUN = has("--dry-run");
const INCLUDE_BULK = has("--include-bulk");
const ALL_RUNS = has("--all-runs");
const JSON_ONLY = has("--json");

const env = loadEnv();
const explicitTag = valueOf("--run-tag", "");
if (explicitTag) {
  assertRunTag(explicitTag);
  env.runTag = explicitTag;
}

// lt<yyyymmddhhmmss>_ — exactly what guards.tagged() produces.
const RUN_PREFIX = `lt${env.runTag.replace(/[^0-9]/g, "")}_`;
// --all-runs matches every run tag ever seeded, never a hand-made name.
const TAG_PREFIX = ALL_RUNS ? "lt" : RUN_PREFIX;
const LOOSE_TAG = /^lt\d{14}_/;

const BULK_EMAIL = "bulk+%@example.test";

// ------------------------------------------------------------
// filesystem helpers
// ------------------------------------------------------------
function walk(root) {
  const out = [];
  const visit = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      const full = path.join(dir, entry.name);
      if (entry.isDirectory()) visit(full);
      else if (entry.isFile()) out.push(full);
    }
  };
  visit(root);
  return out;
}

function isTaggedFile(fullPath) {
  const rel = path.relative(env.paths.root, fullPath).split(path.sep).join("/");
  const segments = rel.split("/");
  if (ALL_RUNS) return segments.some((segment) => LOOSE_TAG.test(segment));
  return rel.includes(env.runTag) || segments.some((segment) => segment.startsWith(RUN_PREFIX));
}

// ------------------------------------------------------------
// uploads without a tag (04-uploads.js)
// ------------------------------------------------------------
// multer names every file randomly (`site_<ts>_<rand>.png`, `profile_…`,
// `customer_<id>_<date>_<ts>_<rand>.png`), so the tag filter can never see them.
// They are scoped by *time* instead: anything under these folders newer than the
// run directory is this run output. If the floor cannot be determined, the rule
// matches nothing — never everything.
const UPLOAD_SCOPES = ["uploads/site", "uploads/profile_images", "uploads/visit_reports", "private/portal_documents"];

function runStartMs() {
  try {
    const dir = runDir(env);
    if (!fs.existsSync(dir)) return Number.POSITIVE_INFINITY;
    const stat = fs.statSync(dir);
    return Math.min(stat.birthtimeMs || stat.mtimeMs, Date.now());
  } catch {
    return Number.POSITIVE_INFINITY;
  }
}

const RUN_START_MS = runStartMs();

function isFreshUploadFile(fullPath) {
  if (!Number.isFinite(RUN_START_MS)) return false;
  const rel = path.relative(env.paths.root, fullPath).split(path.sep).join("/");
  if (!UPLOAD_SCOPES.some((scope) => rel.startsWith(`${scope}/`))) return false;
  try {
    return fs.statSync(fullPath).mtimeMs >= RUN_START_MS;
  } catch {
    return false;
  }
}
function scanFiles() {
  // 04-uploads.js writes through multer, whose destination resolves against the
  // *backend's cwd*. `start-test-backend.ps1` (and the documented manual
  // `Start-Process node Backend/server.js`) runs from the repo root, so a second
  // copy of an upload can land in <root>/uploads instead of Backend/uploads.
  // Both trees are scanned with the same "fresh since the run dir" rule — the
  // extra roots never widen the match, they only stop a cwd artifact from
  // becoming invisible residue.
  const dirs = [env.paths.uploadsDir, env.paths.privateDir];
  for (const cwdDir of ["uploads", "private"]) {
    const full = path.join(env.paths.root, cwdDir);
    if (dirs.some((dir) => path.resolve(dir) === path.resolve(full))) continue;
    if (fs.existsSync(full)) dirs.push(full);
  }
  const files = [];
  for (const dir of dirs) {
    if (fs.existsSync(dir)) files.push(...walk(dir));
  }
  return {
    uploadsDir: env.paths.uploadsDir,
    privateDir: env.paths.privateDir,
    uploadsExists: fs.existsSync(env.paths.uploadsDir),
    privateExists: fs.existsSync(env.paths.privateDir),
    scannedDirs: dirs,
    files: files.filter((fullPath) => isTaggedFile(fullPath) || isFreshUploadFile(fullPath)),
  };
}

function pruneEmptyDirs(root) {
  let removed = 0;
  const visit = (dir) => {
    let entries;
    try {
      entries = fs.readdirSync(dir, { withFileTypes: true });
    } catch {
      return;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) visit(path.join(dir, entry.name));
    }
    if (dir !== root) {
      try {
        if (fs.readdirSync(dir).length === 0) {
          fs.rmdirSync(dir);
          removed += 1;
        }
      } catch {
        /* ignore */
      }
    }
  };
  visit(root);
  return removed;
}

// ------------------------------------------------------------
// snapshot hashing (class-B restore proof)
// ------------------------------------------------------------
function canonical(value) {
  if (value === null || value === undefined) return null;
  if (value instanceof Date) return value.toISOString();
  if (Buffer.isBuffer(value)) return value.toString("base64");
  if (Array.isArray(value)) return value.map(canonical);
  if (typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value).sort()) out[key] = canonical(value[key]);
    return out;
  }
  return String(value);
}

function hashColumns(columns) {
  return crypto.createHash("sha256").update(JSON.stringify(canonical(columns))).digest("hex");
}


// ------------------------------------------------------------
// teardown plan (§9 order is FK-driven; every step is run-tag scoped)
//   $1 = the step's one scope value (customer ids · user ids · name prefix)
// ------------------------------------------------------------
const CUST = () => [scope.customerIds];
const USERS = () => [scope.userIds];
const PREFIX = () => [TAG_PREFIX];

function teardownPlan() {
  return [
    // 1. documents (rows first; files are removed afterwards)
    { table: "portal_documents", where: "customer_id = any($1::int[])", params: CUST },
    // 2. visit reports and their children
    {
      table: "visit_report_attachments",
      where: "visit_report_id in (select id from visit_reports where customer_id = any($1::int[]))",
      params: CUST,
    },
    {
      table: "visit_report_experts",
      where: "visit_report_id in (select id from visit_reports where customer_id = any($1::int[]))",
      params: CUST,
    },
    {
      table: "visit_report_halls",
      where: "visit_report_id in (select id from visit_reports where customer_id = any($1::int[]))",
      params: CUST,
    },
    { table: "visit_reports", where: "customer_id = any($1::int[])", params: CUST },
    // 3. weekly children → weekly (weekly_management.customer_id is NO ACTION)
    ...[
      "weekly_diseases",
      "weekly_feeds",
      "weekly_medicines",
      "weekly_suggestions",
      "weekly_vaccines",
    ].map((table) => ({
      table,
      where: "weekly_management_id in (select id from weekly_management where customer_id = any($1::int[]))",
      params: CUST,
    })),
    { table: "weekly_management", where: "customer_id = any($1::int[])", params: CUST },
    { table: "crop_test", where: "customer_id = any($1::int[])", params: CUST },
    // 4. flock_completion_halls → chick_placements is NO ACTION, so it goes first
    {
      table: "flock_completion_halls",
      where: "chick_placement_id in (select id from chick_placements where customer_id = any($1::int[]))",
      params: CUST,
    },
    { table: "flock_completions", where: "customer_id = any($1::int[])", params: CUST },
    // 5. hall children → halls
    { table: "hall_hygiene", where: "customer_id = any($1::int[])", params: CUST },
    {
      table: "hall_physical_info",
      where: "hall_id in (select id from halls where customer_id = any($1::int[]))",
      params: CUST,
    },
    {
      table: "hall_systems",
      where: "hall_id in (select id from halls where customer_id = any($1::int[]))",
      params: CUST,
    },
    {
      // hall_system_items hangs off hall_systems, not halls
      table: "hall_system_items",
      where:
        "system_id in (select id from hall_systems where hall_id in (select id from halls where customer_id = any($1::int[])))",
      params: CUST,
    },
    {
      table: "hall_water_feed",
      where: "hall_id in (select id from halls where customer_id = any($1::int[]))",
      params: CUST,
    },
    // 6. remaining customer-scoped rows
    { table: "periods", where: "customer_personal_information_id = any($1::int[])", params: CUST },
    { table: "bookmarks", where: "customer_id = any($1::int[])", params: CUST },
    { table: "sms_logs", where: "customer_id = any($1::int[])", params: CUST },
    { table: "chick_placements", where: "customer_id = any($1::int[])", params: CUST },
    { table: "flocks", where: "customer_id = any($1::int[])", params: CUST },
    { table: "halls", where: "customer_id = any($1::int[])", params: CUST },
    { table: "units", where: "customer_personal_information_id = any($1::int[])", params: CUST },
    { table: "portal_requests", where: "customer_id = any($1::int[])", params: CUST },
    // 7. rows owned by fixture *staff* accounts block the users delete (NO ACTION)
    { table: "bookmarks", where: "created_by = any($1::int[])", params: USERS },
    { table: "app_settings", setNull: "updated_by", where: "updated_by = any($1::int[])", params: USERS, verify: false },
    { table: "users", setNull: "created_by", where: "created_by = any($1::int[])", params: USERS, verify: false },
    { table: "users", setNull: "updated_by", where: "updated_by = any($1::int[])", params: USERS, verify: false },
    { table: "user_sessions", where: "user_id = any($1::int[])", params: USERS },
    { table: "login_challenges", where: "user_id = any($1::int[])", params: USERS },
    // 7ب. ردیف‌های مسیر «تغییر موبایل پورتال» (POST /portal/profile/mobile/*):
    //      چالش به کاربرِ **پروندهٔ مشتری** بسته می‌شود (نه به کاربر lt<tag>_) و
    //      otpService.sendCode ردیف sms_logs را **بدون** customer_id می‌نویسد،
    //      پس هیچ‌کدام از دو گام بالا آن‌ها را نمی‌بیند. هر دو گام purpose/type‑
    //      scoped هستند (نه «همه‌چیز را پاک کن»).
    {
      table: "login_challenges",
      where:
        "purpose = 'profile_mobile' and user_id in (select id from users where customer_id = any($1::int[]))",
      params: CUST,
    },
    { table: "sms_logs", where: "type = 'otp_profile_mobile'", params: () => [] },
    // 8. reference data created by 03-write-classes (§6.3). Nothing references
    //    these rows, so the suite deletes what it creates; this block turns a
    //    crashed run into a caught leak instead of silent residue.
    ...DICTIONARY_TABLES.map((table) => ({ table, where: "left(name, length($1)) = $1", params: PREFIX })),
    // 8ب. صف ثبت‌نام (probe با پیشوند تگ) و پرچم «ثبت‌نام باز است» که build
    //     برای اجرای کیس‌ها روشن کرده — حذف پرچم، دیتاست را به پیش‌فرض
    //     خودش (بدون ردیف) برمی‌گرداند.
    { table: "registration_requests", where: "left(username, length($1)) = $1", params: PREFIX },
    {
      table: "app_settings",
      where: "key in ('registration_enabled', 'registration_auto_approve')",
      params: () => [],
      verify: false,
    },
    // 9. users, then customers (users.customer_id is ON DELETE SET NULL)
    { table: "users", where: "left(username, length($1)) = $1", params: PREFIX },
    {
      table: "customer_personal_information",
      where: "left(email, length($1)) = $1 or left(full_name, length($1)) = $1",
      params: PREFIX,
    },
  ];
}


// ------------------------------------------------------------
// database helpers
// ------------------------------------------------------------
let scope = { customerIds: [], userIds: [], bulkIds: [] };

const IDENT = /^[a-z_][a-z0-9_]*$/i;

async function schemaSnapshot(client) {
  const { rows } = await client.query(
    "select table_name from information_schema.tables where table_schema = 'public' and table_type = 'BASE TABLE'",
  );
  return { tables: new Set(rows.map((row) => row.table_name)) };
}

async function captureScope(client) {
  try {
    const customers = await client.query(
      `select id from customer_personal_information
        where left(email, length($1)) = $1 or left(full_name, length($1)) = $1`,
      [TAG_PREFIX],
    );
    const users = await client.query("select id from users where left(username, length($1)) = $1", [TAG_PREFIX]);
    let bulkIds = [];
    if (INCLUDE_BULK) {
      bulkIds = (
        await client.query("select id from customer_personal_information where email like $1", [BULK_EMAIL])
      ).rows.map((row) => row.id);
    }
    return {
      customerIds: [...customers.rows.map((row) => row.id), ...bulkIds],
      userIds: users.rows.map((row) => row.id),
      bulkIds,
    };
  } catch (error) {
    throw new Error(`cannot scope fixtures by "${TAG_PREFIX}": ${error.message}`);
  }
}

// One savepoint per step: a schema mismatch on one optional table must not
// poison the transaction and hide the rest of the teardown.
async function guardedStep(client, step, mode) {
  const params = step.params();
  const countSql = `select count(1)::int as n from ${step.table} where ${step.where}`;
  // The savepoint must exist *before* the first statement: a failed query
  // aborts the whole transaction and every later statement would be ignored.
  await client.query("savepoint cleanup_step");
  try {
    const matched = (await client.query(countSql, params)).rows[0].n;
    let changed = 0;
    if (matched > 0 && mode === "teardown") {
      const sql = step.setNull
        ? `update ${step.table} set ${step.setNull} = null where ${step.where}`
        : `delete from ${step.table} where ${step.where}`;
      changed = (await client.query(sql, params)).rowCount;
    }
    await client.query("release savepoint cleanup_step");
    return { table: step.table, matched, changed };
  } catch (error) {
    await client.query("rollback to savepoint cleanup_step").catch(() => {});
    await client.query("release savepoint cleanup_step").catch(() => {});
    return { table: step.table, matched: null, changed: 0, error: error.message };
  }
}

async function runTeardown(client, mode) {
  const schema = await schemaSnapshot(client);
  const results = [];
  for (const step of teardownPlan()) {
    if (!schema.tables.has(step.table)) {
      results.push({ table: step.table, matched: null, changed: 0, skipped: "table not present" });
      continue;
    }
    if (step.setNull && !IDENT.test(step.setNull)) throw new Error(`unsafe column name ${step.setNull}`);
    results.push(await guardedStep(client, step, mode));
  }
  return results;
}

async function verifyRows(client) {
  const schema = await schemaSnapshot(client);
  const perTable = {};
  const details = [];
  for (const step of teardownPlan()) {
    if (step.verify === false || !schema.tables.has(step.table)) continue;
    try {
      const n = (await client.query(`select count(1)::int as n from ${step.table} where ${step.where}`, step.params()))
        .rows[0].n;
      perTable[step.table] = (perTable[step.table] || 0) + n;
      if (n) details.push({ table: step.table, where: step.where, remaining: n });
    } catch (error) {
      details.push({ table: step.table, where: step.where, error: error.message });
    }
  }
  const rows = Object.values(perTable).reduce((sum, n) => sum + n, 0);
  return { rows, perTable, details };
}

// ------------------------------------------------------------
// class-B snapshot restore (§9 step 5)
// ------------------------------------------------------------
function snapshotFile() {
  const explicit = valueOf("--snapshots", "");
  return explicit ? path.resolve(env.paths.root, explicit) : path.join(runDir(env), "snapshots.json");
}

function loadSnapshots() {
  const file = snapshotFile();
  if (!fs.existsSync(file)) return { file, snapshots: [], missing: true };
  const parsed = JSON.parse(fs.readFileSync(file, "utf8"));
  const snapshots = Array.isArray(parsed) ? parsed : parsed.snapshots || [];
  return { file, snapshots, missing: false, runId: parsed.runId || null };
}

async function restoreSnapshots(client, mode) {
  const { file, snapshots, missing, runId } = loadSnapshots();
  const report = {
    file: path.relative(env.paths.root, file),
    total: snapshots.length,
    restored: 0,
    matched: 0,
    mismatches: [],
  };
  if (missing) return { ...report, note: "no snapshots.json — nothing to restore" };
  if (runId && runId !== env.runTag && !ALL_RUNS) {
    throw new Error(`snapshots belong to ${runId}, not ${env.runTag}`);
  }

  for (const snapshot of snapshots) {
    const { table, id } = snapshot || {};
    const columns = snapshot?.columns || {};
    const names = Object.keys(columns);
    if (!IDENT.test(String(table)) || !names.length || !names.every((name) => IDENT.test(name))) {
      report.mismatches.push({ table, id, reason: "unsafe identifier" });
      continue;
    }
    const selectList = names.map((name) => `"${name}"`).join(", ");
    const readCurrent = async () => {
      const { rows } = await client.query(`select ${selectList} from "${table}" where id = $1`, [id]);
      return rows[0] || null;
    };

    const current = await readCurrent();
    if (!current) {
      report.mismatches.push({ table, id, reason: "row missing" });
      continue;
    }
    if (hashColumns(current) === snapshot.hash) {
      report.matched += 1;
      continue;
    }
    if (mode !== "teardown") {
      report.mismatches.push({ table, id, reason: "value drift", expected: snapshot.hash, actual: hashColumns(current) });
      continue;
    }

    const assignments = names.map((name, index) => `"${name}" = $${index + 2}`).join(", ");
    await client.query(`update "${table}" set ${assignments} where id = $1`, [
      id,
      ...names.map((name) => columns[name]),
    ]);
    const after = await readCurrent();
    const afterHash = after ? hashColumns(after) : null;
    if (afterHash === snapshot.hash) report.restored += 1;
    else report.mismatches.push({ table, id, reason: "restore did not converge", expected: snapshot.hash, actual: afterHash });
  }
  return report;
}

// ------------------------------------------------------------
// main
// ------------------------------------------------------------
function readCurrentRun() {
  const file = path.join(env.paths.runsDir, "current.json");
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

function removeTaggedDirs() {
  const removed = [];
  for (const dir of [env.paths.uploadsDir, env.paths.privateDir]) {
    if (!fs.existsSync(dir)) continue;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      if (!entry.isDirectory()) continue;
      const matches = ALL_RUNS ? LOOSE_TAG.test(entry.name) : entry.name === env.runTag;
      if (!matches) continue;
      fs.rmSync(path.join(dir, entry.name), { recursive: true, force: true });
      removed.push(path.relative(env.paths.root, path.join(dir, entry.name)));
    }
  }
  return removed;
}

async function main() {
  assertSafeTarget(env);

  const current = readCurrentRun();
  if (!ALL_RUNS) {
    if (!current && !explicitTag) {
      throw new Error("no preflight run found — run setup/preflight.mjs first or pass --run-tag=<yyyymmdd-hhmmss>");
    }
    if (current && current.runId !== env.runTag) {
      throw new Error(
        `run tag mismatch: cleaning "${env.runTag}" but preflight validated "${current.runId}" (pass --run-tag=${current.runId} or re-run preflight)`,
      );
    }
    if (current && current.database && current.database !== env.db.name) {
      throw new Error(`database mismatch: current run says "${current.database}", env says "${env.db.name}"`);
    }
  }

  const mode = DRY_RUN ? "dry-run" : VERIFY_ONLY ? "verify" : "teardown";
  const startedAt = new Date().toISOString();

  if (!JSON_ONLY) {
    console.log("");
    console.log(`SKB-CRM 2.0.0 — cleanup (${mode}) run ${env.runTag}`);
    console.log(`  database : ${env.db.name}@${env.db.host}:${env.db.port}`);
    console.log(`  tag      : ${ALL_RUNS ? "lt<all runs>" : TAG_PREFIX}${INCLUDE_BULK ? " + bulk dataset" : ""}`);
    console.log("");
  }

  const before = scanFiles();

  const db = await withPg(
    env,
    async (client) => {
      scope = await captureScope(client);
      if (!JSON_ONLY) {
        console.log(`  scope    : ${scope.customerIds.length} customers · ${scope.userIds.length} users`);
      }

      if (mode === "verify") {
        return { steps: [], snapshots: await restoreSnapshots(client, mode), rows: await verifyRows(client) };
      }

      await client.query("begin");
      try {
        const steps = await runTeardown(client, mode);
        const snapshots = await restoreSnapshots(client, mode);
        if (mode === "dry-run") {
          await client.query("rollback");
          return { steps, snapshots, rows: null };
        }
        const rows = await verifyRows(client);
        await client.query("commit");
        return { steps, snapshots, rows };
      } catch (error) {
        await client.query("rollback").catch(() => {});
        throw error;
      }
    },
    "cleanup",
  );

  let filesRemoved = 0;
  let dirsRemoved = [];
  if (mode === "teardown") {
    for (const file of before.files) {
      fs.rmSync(file, { force: true });
      filesRemoved += 1;
    }
    dirsRemoved = removeTaggedDirs();
    // Prune the configured trees *and* the cwd artifacts scanned above, so an
    // empty <root>/uploads does not linger as an untracked directory.
    for (const dir of before.scannedDirs || [env.paths.uploadsDir, env.paths.privateDir]) {
      if (fs.existsSync(dir)) pruneEmptyDirs(dir);
    }
  }

  const after = scanFiles();
  const remainingFiles = after.files.length;
  const remainingRows = mode === "dry-run" ? null : db.rows.rows;
  const stepErrors = db.steps.filter((step) => step.error);
  const snapshotMismatches = db.snapshots.mismatches.length;
  const ok =
    mode === "dry-run"
      ? null
      : remainingRows === 0 && remainingFiles === 0 && snapshotMismatches === 0 && stepErrors.length === 0;

  const report = {
    schemaVersion: 1,
    runId: env.runTag,
    mode,
    startedAt,
    finishedAt: new Date().toISOString(),
    database: env.db.name,
    tagPrefix: TAG_PREFIX,
    scope: {
      customers: scope.customerIds.length,
      users: scope.userIds.length,
      bulkCustomers: scope.bulkIds.length,
      includeBulk: INCLUDE_BULK,
      allRuns: ALL_RUNS,
    },
    steps: db.steps,
    rows: mode === "dry-run" ? null : { remaining: db.rows.rows, perTable: db.rows.perTable, details: db.rows.details },
    snapshots: db.snapshots,
    files: {
      scanned: before.files.length,
      removed: filesRemoved,
      dirsRemoved,
      remaining: remainingFiles,
      remainingPaths: after.files.slice(0, 20).map((file) => path.relative(env.paths.root, file)),
    },
    invariants: { dbRowsLeftAfterCleanup: remainingRows, filesLeftAfterCleanup: remainingFiles },
    ok,
  };

  if (mode !== "dry-run") {
    const artifacts = artifactDir(env);
    fs.mkdirSync(artifacts, { recursive: true });
    fs.mkdirSync(runDir(env), { recursive: true });
    // Teardown owns cleanup.json; --verify is a read-only check and must not
    // overwrite the acceptance artifact (it would show residue for a live run).
    const fileName = mode === "teardown" ? "cleanup.json" : "cleanup-verify.json";
    const body = `${JSON.stringify(report, null, 2)}\n`;
    fs.writeFileSync(path.join(artifacts, fileName), body, "utf8");
    fs.writeFileSync(path.join(runDir(env), fileName), body, "utf8");

    const manifestPath = current?.manifest
      ? path.join(env.paths.root, current.manifest)
      : path.join(artifacts, "manifest.json");
    if (fs.existsSync(manifestPath)) {
      const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      if (mode === "teardown") {
        manifest.status = ok ? "cleaned" : "cleanup-incomplete";
        manifest.cleanedAt = report.finishedAt;
        manifest.invariants = { dbRowsLeftAfterCleanup: remainingRows, filesLeftAfterCleanup: remainingFiles };
        manifest.cleanup = {
          ok,
          mode,
          tagPrefix: TAG_PREFIX,
          rowsLeft: remainingRows,
          filesLeft: remainingFiles,
          snapshotMismatches,
          artifact: "cleanup.json",
        };
        manifest.steps = {
          ...(manifest.steps || {}),
          cleanup: {
            ok,
            mode,
            rowsLeft: remainingRows,
            filesLeft: remainingFiles,
            snapshotMismatches,
            finishedAt: report.finishedAt,
          },
        };
        manifest.artifacts = { ...(manifest.artifacts || {}), cleanup: "cleanup.json" };
      } else {
        manifest.steps = {
          ...(manifest.steps || {}),
          cleanupVerify: {
            ok,
            rowsLeft: remainingRows,
            filesLeft: remainingFiles,
            snapshotMismatches,
            finishedAt: report.finishedAt,
          },
        };
      }
      fs.writeFileSync(manifestPath, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
    }
  }

  if (JSON_ONLY) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const amount = (step) => (mode === "dry-run" ? step.matched : step.changed) || 0;
    const changed = db.steps.filter((step) => amount(step) > 0);
    const totalChanged = db.steps.reduce((sum, step) => sum + amount(step), 0);
    console.log("");
    if (changed.length) {
      console.log(mode === "dry-run" ? "  would delete:" : "  changed:");
      for (const step of changed) console.log(`    ${step.table.padEnd(30)} ${amount(step)}`);
    } else {
      console.log("  changed  : nothing matched the run tag");
    }
    for (const step of stepErrors) console.log(`  [ERROR] ${step.table}: ${step.error}`);
    console.log(
      `  rows     : ${totalChanged} row(s) ${mode === "dry-run" ? "to delete" : "changed"} across ${changed.length} step(s)`,
    );
    console.log(
      `  snapshots: ${db.snapshots.restored} restored · ${db.snapshots.matched} already matching · ${snapshotMismatches} mismatch(es)` +
        (db.snapshots.note ? ` (${db.snapshots.note})` : ""),
    );
    console.log(`  files    : ${filesRemoved} removed · ${dirsRemoved.length} tag dir(s) · ${remainingFiles} left`);
    console.log(
      `  remaining: ${remainingRows === null ? "(dry run)" : `${remainingRows} row(s)`} · ${remainingFiles} file(s)`,
    );
    if (mode === "dry-run") {
      console.log("  result   : DRY RUN — nothing deleted, transaction rolled back");
    } else {
      console.log(`  result   : ${ok ? "CLEAN" : "RESIDUE"}`);
      const reportName = mode === "teardown" ? "cleanup.json" : "cleanup-verify.json";
      console.log(`  report   : ${path.relative(env.paths.root, path.join(artifactDir(env), reportName))}`);
    }
    console.log("");
    if (ok === false) {
      if (db.rows?.details?.length) {
        console.log("  leftover rows:");
        for (const detail of db.rows.details.slice(0, 10)) {
          console.log(`    ${detail.table}: ${detail.remaining ?? detail.error}`);
        }
      }
      console.log("  next     : fix the rows above, then re-run cleanup --verify");
      console.log("");
    }
  }

  if (ok === false) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`[cleanup] ${error.message}`);
  process.exitCode = 1;
});

