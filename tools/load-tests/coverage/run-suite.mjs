#!/usr/bin/env node
// ============================================================
// coverage/run-suite.mjs  (G5 runner)
// Generic driver for the coverage suites that only need pass/fail aggregation:
//   02-role-matrix.js   LTRM → role-matrix.json
//   03-write-classes.js LTWC → write-classes.json
//   04-uploads.js       LTUP → uploads.json
// ------------------------------------------------------------
// Usage:
//   node tools/load-tests/coverage/run-suite.mjs --script=02-role-matrix.js \
//        --prefix=LTRM --artifact=role-matrix.json
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { artifactDir, loadEnv, runDir, LOADTEST_DIR, ROOT } from "../lib/env.mjs";
import { assertSafeTarget } from "../lib/guards.mjs";
import { recordStep } from "../lib/manifest.mjs";

// Artifact name → manifest step key, so every suite lands in the same place.
const STEP_KEYS = {
  "role-matrix.json": "roleMatrix",
  "write-classes.json": "writeClasses",
  "uploads.json": "uploads",
  "journeys.json": "journeys",
};

function arg(name, fallback) {
  const hit = process.argv.find((value) => value.startsWith(`--${name}=`));
  return hit ? hit.slice(name.length + 3) : fallback;
}

const SCRIPT_NAME = arg("script");
const PREFIX = arg("prefix");
const ARTIFACT_NAME = arg("artifact");

if (!SCRIPT_NAME || !PREFIX || !ARTIFACT_NAME) {
  console.error("[run-suite] usage: --script=<file.js> --prefix=<MARKER> --artifact=<file.json>");
  process.exitCode = 2;
  process.exit();
}

const env = loadEnv();
assertSafeTarget(env);

const SCRIPT = path.join(LOADTEST_DIR, "k6", "coverage", SCRIPT_NAME);
const ARTIFACT = artifactDir(env);
const RUN = runDir(env);

function runK6() {
  fs.mkdirSync(RUN, { recursive: true });
  const args = [
    "run",
    "--quiet",
    "--no-color",
    `--summary-export=${path.join(RUN, `${ARTIFACT_NAME.replace(/\.json$/, "")}-k6-raw.json`)}`,
    "-e",
    `RUN_TAG=${env.runTag}`,
    "-e",
    `BASE_URL=${env.baseUrl}`,
    // 04-uploads.js completes the portal mobile-change OTP with this code; the
    // backend must run with the same LOGIN_OTP_TEST_CODE (non-production only).
    "-e",
    `OTP_TEST_CODE=${env.otpTestCode}`,
    SCRIPT,
  ];
  console.log(`[run-suite] k6 ${args.join(" ")}`);
  const result = spawnSync(env.k6.bin, args, {
    cwd: ROOT,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, K6_NO_COLOR: "true" },
  });
  if (result.error) throw new Error(`cannot start k6 (${env.k6.bin}): ${result.error.message}`);
  return { status: result.status, output: `${result.stdout || ""}\n${result.stderr || ""}` };
}

function parseMarkers(output) {
  const records = [];
  const pattern = new RegExp(`msg="${PREFIX} (\\{.*\\})" source=console`);
  for (const line of output.split(/\r?\n/)) {
    const match = pattern.exec(line);
    if (!match) continue;
    try {
      records.push(JSON.parse(match[1].replace(/\\"/g, '"')));
    } catch (error) {
      console.warn(`[run-suite] unparsable marker (${error.message}): ${match[1].slice(0, 120)}`);
    }
  }
  return records;
}

function main() {
  if (!fs.existsSync(SCRIPT)) throw new Error(`missing k6 script: ${SCRIPT}`);
  const { status, output } = runK6();
  const records = parseMarkers(output);
  if (!records.length) {
    console.error(output.split(/\r?\n/).slice(-40).join("\n"));
    throw new Error("k6 produced no records — see output above");
  }

  const failed = records.filter((record) => !record.ok);
  const leaks = records.filter((record) => record.leak);
  // 03-write-classes reports a 2xx on a denied route as `mismatch`; it is an
  // authorization regression and must not be hidden inside the generic failure
  // list (role-matrix and uploads never set the flag, so it stays 0 there).
  const mismatches = records.filter((record) => record.mismatch);
  // Conditional mounts that are not registered at runtime (404). Informational:
  // they stay in `counts` so the ledger can explain why total ≠ passed + failed.
  const absent = records.filter((record) => record.absent);

  const artifact = {
    schemaVersion: 1,
    runId: env.runTag,
    suite: SCRIPT_NAME.replace(/\.js$/, ""),
    generatedAt: new Date().toISOString(),
    baseUrl: env.baseUrl,
    k6: { exitCode: status, bin: env.k6.bin },
    counts: {
      total: records.length,
      passed: records.length - failed.length,
      failed: failed.length,
      crossTenantLeaks: leaks.length,
      mismatches: mismatches.length,
      absent: absent.length,
    },
    failures: failed.map((record) => ({
      case: record.case,
      name: record.name || null,
      id: record.id || null,
      role: record.role || null,
      actor: record.actor,
      url: record.url,
      expect: record.expect,
      status: record.status,
      leak: Boolean(record.leak),
      mismatch: Boolean(record.mismatch),
      capture: record.capture || null,
      error: record.error || null,
    })),
    mismatches: mismatches.map((record) => ({
      id: record.id,
      class: record.class || null,
      actor: record.actor,
      url: record.url,
      expect: record.expect,
      status: record.status,
    })),
    absentCases: absent.map((record) => ({
      id: record.id,
      actor: record.actor,
      url: record.url,
      expect: record.expect,
      status: record.status,
      note: record.note || null,
    })),
    results: records,
  };

  fs.mkdirSync(ARTIFACT, { recursive: true });
  const file = path.join(ARTIFACT, ARTIFACT_NAME);
  fs.writeFileSync(file, `${JSON.stringify(artifact, null, 2)}\n`, "utf8");

  const ok = !failed.length && !leaks.length && !mismatches.length && status === 0;
  recordStep(env, STEP_KEYS[ARTIFACT_NAME] || SCRIPT_NAME.replace(/\.js$/, ""), {
    ok,
    artifact: ARTIFACT_NAME,
    suite: artifact.suite,
    counts: artifact.counts,
    k6ExitCode: status,
  });

  console.log("");
  console.log(`SKB-CRM 2.0.0 — ${SCRIPT_NAME} (${env.runTag})`);
  console.log(`  cases    : ${artifact.counts.total}`);
  console.log(`  passed   : ${artifact.counts.passed}`);
  console.log(`  failed   : ${artifact.counts.failed}`);
  console.log(`  leaks    : ${artifact.counts.crossTenantLeaks}`);
  console.log(`  mismatch : ${artifact.counts.mismatches}`);
  console.log(`  absent   : ${artifact.counts.absent}`);
  for (const record of failed.slice(0, 25)) {
    const label = record.id ? `${record.id} as ${record.role}` : `${record.case} ${record.name}`;
    console.log(
      `    x ${label} [${record.actor}] expect ${(record.expect || []).join("|")} → ${record.status}` +
        `${record.leak ? " LEAK" : ""}${record.mismatch ? " MISMATCH" : ""}${record.error ? ` ${record.error}` : ""}`,
    );
  }
  console.log(`  artifact : ${path.relative(ROOT, file).replace(/\\/g, "/")}`);
  console.log("");

  if (failed.length || leaks.length || mismatches.length || status !== 0) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  console.error(`[run-suite] ${error.message}`);
  process.exitCode = 1;
}
