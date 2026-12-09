#!/usr/bin/env node
// ============================================================
// setup/preflight.mjs
// Gate #1 of the suite. Read-only except for one TEMP TABLE write probe.
// ------------------------------------------------------------
// Everything downstream (k6 setup(), seed, coverage, capacity, cleanup)
// refuses to run unless this file produced a green report for the SAME
// run id and database, so a mis-pointed DB_NAME can never be load-tested.
//
// Usage:
//   node tools/load-tests/setup/preflight.mjs
//   node tools/load-tests/setup/preflight.mjs --json
//   node tools/load-tests/setup/preflight.mjs --skip-matrix
// Exit codes: 0 = all required checks pass, 1 = at least one failure.
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { loadEnv, runDir, artifactDir, writeCurrentRun, EXPECTED_DB_NAME, EXPECTED_PORT } from "../lib/env.mjs";
import { checkSafeTarget, productionDbName, warnOnStrayUploads } from "../lib/guards.mjs";
import { withPg, dbIdentity, writeProbe, extensionInfo, leftoverFixtures } from "../lib/pg.mjs";
import {
  PLANNED_ARTIFACTS,
  REQUIRED_ARTIFACTS,
  datasetName,
  readManifest,
  thresholdsMeta,
  writeManifest,
} from "../lib/manifest.mjs";

const argv = process.argv.slice(2);
const JSON_ONLY = argv.includes("--json");
const SKIP_MATRIX = argv.includes("--skip-matrix");

const checks = [];
const record = (name, status, detail, extra = {}) => {
  checks.push({ name, status, detail, ...extra });
  if (!JSON_ONLY) {
    const icon = { pass: "PASS", warn: "WARN", fail: "FAIL", skip: "SKIP" }[status];
    console.log(`  [${icon}] ${name} — ${detail}`);
  }
};

function checkNode() {
  const major = Number(process.versions.node.split(".")[0]);
  record(
    "node",
    major >= 18 ? "pass" : "fail",
    `v${process.versions.node}${major >= 18 ? "" : " (>=18 required for global fetch / AbortSignal.timeout)"}`,
  );
}

function checkSafety(env) {
  if (!env.envFileFound) {
    record("env-file", "warn", `no ${path.basename(env.envFile)} — using defaults (copy config/env.loadtest.example)`);
  } else {
    record("env-file", "pass", env.envFile);
  }
  const { errors, warnings } = checkSafeTarget(env);
  const prod = productionDbName();
  record(
    "db-target",
    errors.length ? "fail" : "pass",
    `DB=${env.db.name}@${env.db.host}:${env.db.port} (production guard: ${prod || "Backend/.env missing"})`,
  );
  for (const error of errors) record("db-target", "fail", error);
  for (const warning of warnings) record("db-target", "warn", warning);
  return errors;
}

async function checkDatabase(env) {
  try {
    const result = await withPg(
      env,
      async (client) => ({
        identity: await dbIdentity(client),
        writeOk: await writeProbe(client),
        extensions: await extensionInfo(client),
        leftovers: await leftoverFixtures(client),
      }),
      "preflight",
    );

    const identity = result.identity;
    const exact = identity.database === env.db.name && identity.database === EXPECTED_DB_NAME;
    record(
      "db-identity",
      exact ? "pass" : "fail",
      `current_database=${identity.database} user=${identity.user} server=${identity.version}`,
      { identity },
    );
    record("db-write-probe", result.writeOk ? "pass" : "fail", "temp-table insert inside rolled-back transaction");
    record(
      "pg_stat_statements",
      result.extensions.available ? "pass" : "warn",
      result.extensions.available ? `${result.extensions.statements} statements recorded` : result.extensions.reason,
    );
    if (result.leftovers.table) {
      const dirty =
        (result.leftovers.users || 0) + (result.leftovers.customers || 0) + (result.leftovers.documents || 0);
      record(
        "leftover-fixtures",
        dirty ? "warn" : "pass",
        dirty
          ? `${result.leftovers.users} lt* users / ${result.leftovers.customers} lt* customers / ${result.leftovers.documents} lt* documents left from earlier runs — run cleanup --verify first`
          : "no lt* fixtures present",
      );
    } else {
      record("leftover-fixtures", "warn", "users table not found — has the schema been restored?");
    }
    return result;
  } catch (error) {
    record("db-connect", "fail", `${error.code || ""} ${error.message}`.trim());
    return null;
  }
}

async function checkBackend(env) {
  if (env.flags.skipBackendProbe) {
    record("backend", "skip", "LOADTEST_SKIP_BACKEND_PROBE=1");
    return null;
  }
  const url = `${env.baseUrl}/api/captcha`;
  const started = Date.now();
  try {
    const response = await fetch(url, { signal: AbortSignal.timeout(5000), headers: { "x-loadtest": "preflight" } });
    const ms = Date.now() - started;
    const body = await response.text();
    record("backend", response.ok ? "pass" : "fail", `${url} → ${response.status} in ${ms}ms`, {
      status: response.status,
      ms,
      sample: body.slice(0, 120),
    });
    return { status: response.status, ms };
  } catch (error) {
    record(
      "backend",
      "fail",
      `${url} unreachable (${error.message}) — start it with setup/start-test-backend.ps1 (Windows) or setup/start-test-backend.sh`,
    );
    return null;
  }
}

function checkUploads(env) {
  const warnings = warnOnStrayUploads(env);
  const blocking = warnings.filter((warning) => warning.includes("customer_undefined"));
  for (const warning of warnings) record("uploads", blocking.includes(warning) ? "fail" : "warn", warning);
  if (!warnings.length) record("uploads", "pass", `${env.paths.uploadsDir} + ${env.paths.privateDir}`);
  return warnings;
}

function checkK6(env) {
  const result = spawnSync(env.k6.bin, ["version"], { encoding: "utf8", shell: false });
  if (result.error || result.status !== 0) {
    record("k6", "warn", `\`${env.k6.bin} version\` unavailable — capacity profiles need k6 in PATH`);
    return null;
  }
  const version = (result.stdout || result.stderr || "").trim().split("\n")[0];
  record("k6", "pass", version);
  return version;
}

function checkMatrix(env) {
  if (SKIP_MATRIX) {
    record("endpoint-matrix", "skip", "--skip-matrix");
    return null;
  }
  const script = path.join(env.paths.loadtest, "build", "build-endpoint-matrix.mjs");
  const result = spawnSync(process.execPath, [script, "--check"], { encoding: "utf8", cwd: env.paths.root });
  const output = `${result.stdout || ""}${result.stderr || ""}`.trim();
  const failures = output
    .split("\n")
    .filter((line) => line.includes("FAIL") || line.includes("ERROR"))
    .join(" | ");
  record(
    "endpoint-matrix",
    result.status === 0 ? "pass" : "fail",
    result.status === 0 ? "147 GET / 174 writes locked (34 routers)" : failures || output,
  );
  return result.status === 0;
}

function gitCommit() {
  const result = spawnSync("git", ["rev-parse", "--short", "HEAD"], { encoding: "utf8" });
  return result.status === 0 ? result.stdout.trim() : null;
}

async function main() {
  const env = loadEnv({ fresh: true });

  if (!JSON_ONLY) {
    console.log("");
    console.log("SKB-CRM 2.0.0 — load-test preflight");
    console.log(`  run tag  : ${env.runTag}`);
    console.log(`  backend  : ${env.baseUrl}`);
    console.log(`  database : ${env.db.name}@${env.db.host}:${env.db.port}`);
    console.log(`  env file : ${env.envFileFound ? env.envFile : "(defaults — copy config/env.loadtest.example)"}`);
    console.log("");
  }

  checkNode();
  const safetyErrors = checkSafety(env);

  let identity = null;
  if (safetyErrors.length) {
    record("db-connect", "skip", "skipped: target failed the safety gate");
  } else {
    const db = await checkDatabase(env);
    identity = db ? db.identity : null;
  }
  const backend = await checkBackend(env);
  checkUploads(env);
  const k6 = checkK6(env);
  const matrixLocked = checkMatrix(env);

  const report = {
    schemaVersion: 1,
    runId: env.runTag,
    runTag: env.runTag,
    checkedAt: new Date().toISOString(),
    baseUrl: env.baseUrl,
    port: env.port,
    database: { name: env.db.name, host: env.db.host, port: env.db.port, user: env.db.user, identity },
    host: { node: process.versions.node, platform: process.platform, k6 },
    matrixLocked,
    backendProbe: backend,
    checks,
    ok: !checks.some((check) => check.status === "fail"),
    failed: checks.filter((check) => check.status === "fail").map((check) => check.name),
    warnings: checks.filter((check) => check.status === "warn").map((check) => check.name),
  };

  const runPath = runDir(env);
  const artifacts = artifactDir(env);
  fs.mkdirSync(runPath, { recursive: true });
  fs.mkdirSync(artifacts, { recursive: true });
  fs.writeFileSync(path.join(runPath, "preflight.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  fs.writeFileSync(path.join(artifacts, "preflight.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");

  // The manifest is the run's spine: identity + thresholds first, artifacts as
  // each later step produces them. Re-running preflight for the *same* tag
  // (RUN_TAG=…) keeps what already happened (steps, artifacts, cleanup proof).
  const manifestPath = path.join(artifacts, "manifest.json");
  const existing = readManifest(env);
  const thresholds = thresholdsMeta();
  const manifest = existing || {
    schemaVersion: 1,
    runId: env.runTag,
    runTag: env.runTag,
    startedAt: report.checkedAt,
    gitCommit: gitCommit(),
    fixtures: {},
    siteAssets: [],
    documents: [],
    artifacts: {},
    steps: {},
  };

  manifest.runId = env.runTag;
  manifest.runTag = env.runTag;
  manifest.status = report.ok ? "preflight-ok" : "preflight-failed";
  manifest.baseUrl = env.baseUrl;
  manifest.database = env.db.name;
  manifest.dataset = manifest.bulk
    ? datasetName(env.seed.portalUsers, manifest.bulk.customers)
    : datasetName(env.seed.portalUsers);
  manifest.profiles = "tools/load-tests/config/profiles.json";
  manifest.thresholds = thresholds;
  manifest.thresholdsHash = thresholds.hash;
  manifest.thresholdsRevision = thresholds.revision;
  manifest.planned = { ...PLANNED_ARTIFACTS };
  manifest.required = [...REQUIRED_ARTIFACTS];
  manifest.artifacts = { ...(manifest.artifacts || {}), preflight: "preflight.json" };
  manifest.steps = {
    ...(manifest.steps || {}),
    preflight: { ok: report.ok, checkedAt: report.checkedAt, failures: report.failed, warnings: report.warnings },
  };
  writeManifest(env, manifest);

  if (report.ok) {
    writeCurrentRun({
      runId: report.runId,
      checkedAt: report.checkedAt,
      baseUrl: env.baseUrl,
      database: env.db.name,
      manifest: path.relative(env.paths.root, manifestPath),
      artifactDir: path.relative(env.paths.root, artifacts),
    });
  }

  if (JSON_ONLY) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const failures = report.failed.length;
    const warnings = report.warnings.length;
    console.log("");
    console.log(`  result  : ${report.ok ? "GREEN" : "RED"} (${warnings} warning(s), ${failures} failure(s))`);
    console.log(`  run id  : ${env.runTag}`);
    console.log(`  report  : ${path.relative(env.paths.root, path.join(runPath, "preflight.json"))}`);
    console.log(`  manifest: ${path.relative(env.paths.root, manifestPath)}`);
    if (!report.ok) console.log("  next    : fix the FAIL lines above, then re-run preflight");
    console.log("");
  }

  if (!report.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`[preflight] fatal: ${error.message}`);
  process.exitCode = 1;
});
