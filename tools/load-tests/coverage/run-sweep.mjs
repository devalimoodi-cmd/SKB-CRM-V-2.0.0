#!/usr/bin/env node
// ============================================================
// coverage/run-sweep.mjs  (G4, step 2)
// Runs k6/coverage/01-endpoint-sweep.js, collects the per-endpoint marker
// lines, writes docs/load-tests/reports/<runId>/coverage.json and compares the
// result with the reviewed golden baseline.
// ------------------------------------------------------------
// Usage:
//   node tools/load-tests/coverage/run-sweep.mjs              # run + compare
//   node tools/load-tests/coverage/run-sweep.mjs --accept      # (re)baseline
//   node tools/load-tests/coverage/run-sweep.mjs --baseline=<file>
//
// Golden policy (plan §6.1): written once on a green sweep, reviewed by hand,
// committed under docs/load-tests/reports/<runId>/golden.json. Later runs fail
// on status or shape drift instead of silently re-baselining.
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { spawnSync } from "node:child_process";
import { artifactDir, loadEnv, runDir, LOADTEST_DIR, ROOT } from "../lib/env.mjs";
import { assertSafeTarget } from "../lib/guards.mjs";
import { recordStep } from "../lib/manifest.mjs";

const ACCEPT = process.argv.includes("--accept");
const BASELINE_ARG = process.argv.find((arg) => arg.startsWith("--baseline="));

const env = loadEnv();
assertSafeTarget(env);

const PLAN_FILE = path.join(LOADTEST_DIR, "fixtures", "coverage-plan.json");
const SCRIPT = path.join(LOADTEST_DIR, "k6", "coverage", "01-endpoint-sweep.js");
const ARTIFACT = artifactDir(env);
const RUN = runDir(env);

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function fail(message) {
  console.error(`[run-sweep] ${message}`);
  process.exitCode = 1;
}

function runK6() {
  const summaryExport = path.join(RUN, "coverage-01-k6-raw.json");
  fs.mkdirSync(RUN, { recursive: true });

  const args = [
    "run",
    "--quiet",
    "--no-color",
    `--summary-export=${summaryExport}`,
    "-e",
    `RUN_TAG=${env.runTag}`,
    "-e",
    `BASE_URL=${env.baseUrl}`,
    SCRIPT,
  ];

  console.log(`[run-sweep] k6 ${args.join(" ")}`);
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
  const pattern = /msg="LTCOV (\{.*\})" source=console/;
  for (const line of output.split(/\r?\n/)) {
    const match = pattern.exec(line);
    if (!match) continue;
    try {
      records.push(JSON.parse(match[1].replace(/\\"/g, '"')));
    } catch (error) {
      console.warn(`[run-sweep] unparsable marker (${error.message}): ${match[1].slice(0, 120)}`);
    }
  }
  return records;
}

function baselinePath() {
  if (BASELINE_ARG) return path.resolve(ROOT, BASELINE_ARG.slice("--baseline=".length));
  const current = path.join(ARTIFACT, "golden.json");
  if (fs.existsSync(current)) return current;
  const root = env.paths.artifactsDir;
  if (!fs.existsSync(root)) return null;
  const candidates = fs
    .readdirSync(root, { withFileTypes: true })
    .filter((entry) => entry.isDirectory() && entry.name !== env.runTag)
    .map((entry) => path.join(root, entry.name, "golden.json"))
    .filter((file) => fs.existsSync(file))
    .sort();
  return candidates.length ? candidates[candidates.length - 1] : null;
}

function compare(records, golden) {
  const drift = [];
  const baseline = new Map((golden.entries || []).map((entry) => [entry.id, entry]));
  for (const record of records) {
    const reference = baseline.get(record.id);
    if (!reference) {
      drift.push({ id: record.id, kind: "new-endpoint", got: `${record.status}/${record.hash}` });
      continue;
    }
    if (reference.hash !== record.hash) {
      drift.push({
        id: record.id,
        kind: "shape-drift",
        got: `${record.status}/${record.hash} ${record.shape}`,
        expected: `${reference.status}/${reference.hash} ${reference.shape}`,
      });
    }
    baseline.delete(record.id);
  }
  for (const [id, reference] of baseline) {
    drift.push({ id, kind: "missing-endpoint", expected: `${reference.status}/${reference.hash}` });
  }
  return drift;
}

function main() {
  if (!fs.existsSync(SCRIPT)) return fail(`missing sweep script: ${SCRIPT}`);
  if (!fs.existsSync(PLAN_FILE)) return fail("missing coverage plan — run build/build-coverage-plan.mjs");
  const plan = readJson(PLAN_FILE);
  if (plan.runId !== env.runTag) return fail(`plan belongs to ${plan.runId}, expected ${env.runTag}`);

  const { status, output } = runK6();
  const records = parseMarkers(output);
  if (!records.length) {
    console.error(output.split(/\r?\n/).slice(-40).join("\n"));
    return fail("k6 produced no endpoint records — see output above");
  }

  const failed = records.filter((record) => !record.ok);
  const missing = plan.entries.filter((entry) => !records.some((record) => record.id === entry.id));

  const coverage = {
    schemaVersion: 1,
    runId: env.runTag,
    suite: "01-endpoint-sweep",
    generatedAt: new Date().toISOString(),
    baseUrl: env.baseUrl,
    k6: { exitCode: status, bin: env.k6.bin },
    counts: {
      planned: plan.counts.executed,
      executed: records.length,
      skipped: plan.counts.skipped,
      passed: records.length - failed.length,
      failed: failed.length,
      missing: missing.length,
    },
    failures: failed.map((record) => ({
      id: record.id,
      actor: record.actor,
      url: record.url,
      expect: record.expect,
      status: record.status,
      error: record.error,
    })),
    entries: records.map((record) => ({
      id: record.id,
      module: record.module,
      actor: record.actor,
      url: record.url,
      status: record.status,
      expect: record.expect,
      hash: record.hash,
      shape: record.shape,
      contentType: record.contentType,
      ms: record.ms,
    })),
    skipped: plan.skipped,
  };

  fs.mkdirSync(ARTIFACT, { recursive: true });
  const artifactFile = path.join(ARTIFACT, "coverage.json");
  fs.writeFileSync(artifactFile, `${JSON.stringify(coverage, null, 2)}\n`, "utf8");

  // golden.json keeps only the reviewed structural baseline (no latencies).
  const golden = {
    schemaVersion: 1,
    runId: env.runTag,
    suite: "01-endpoint-sweep",
    generatedAt: coverage.generatedAt,
    entries: coverage.entries.map((entry) => ({
      id: entry.id,
      status: entry.status,
      hash: entry.hash,
      shape: entry.shape,
      contentType: entry.contentType,
      why: (plan.entries.find((item) => item.id === entry.id) || {}).why || "",
    })),
  };
  const goldenFile = path.join(ARTIFACT, "golden.json");

  if (ACCEPT) {
    if (failed.length || missing.length) {
      return fail("refusing to baseline a sweep with failures or missing endpoints");
    }
    fs.writeFileSync(goldenFile, `${JSON.stringify(golden, null, 2)}\n`, "utf8");
    console.log(`[run-sweep] golden baseline written: ${path.relative(ROOT, goldenFile).replace(/\\/g, "/")}`);
  }

  const baseline = ACCEPT ? null : baselinePath();
  let drift = [];
  if (baseline) {
    drift = compare(coverage.entries, readJson(baseline));
    console.log(`[run-sweep] baseline: ${path.relative(ROOT, baseline).replace(/\\/g, "/")} → ${drift.length} drift(s)`);
    for (const item of drift.slice(0, 25)) {
      console.log(`  - [${item.kind}] ${item.id}`);
      if (item.expected) console.log(`      expected ${item.expected}`);
      if (item.got) console.log(`      got      ${item.got}`);
    }
  } else if (!ACCEPT) {
    console.log("[run-sweep] no golden baseline found — review coverage.json, then run with --accept");
  }

  const statuses = coverage.entries.reduce((acc, entry) => {
    acc[entry.status] = (acc[entry.status] || 0) + 1;
    return acc;
  }, {});

  console.log("");
  console.log(`SKB-CRM 2.0.0 — endpoint sweep (${env.runTag})`);
  console.log(`  planned  : ${coverage.counts.planned} executed + ${coverage.counts.skipped} skipped (matrix GETs)`);
  console.log(`  executed : ${coverage.counts.executed}`);
  console.log(`  status   : ${Object.entries(statuses).map(([key, n]) => `${key}x${n}`).join("  ")}`);
  console.log(
    `  verdict  : ${failed.length ? `${failed.length} FAILED` : missing.length ? `${missing.length} MISSING` : "all as expected"}`,
  );
  for (const record of failed.slice(0, 20)) {
    console.log(`    x ${record.id} [${record.actor}] expect ${record.expect.join("|")} → ${record.status}`);
  }
  console.log(`  artifact : ${path.relative(ROOT, artifactFile).replace(/\\/g, "/")}`);
  console.log("");

  recordStep(env, "coverage", {
    ok: !failed.length && !missing.length && !drift.length && status === 0,
    artifact: "coverage.json",
    counts: coverage.counts,
    statuses,
    drift: drift.length,
    baseline: baseline ? path.relative(ROOT, baseline).replace(/\\/g, "/") : null,
    goldenAccepted: ACCEPT,
    goldenGeneratedAt: golden.generatedAt,
  });

  if (failed.length || missing.length || drift.length || status !== 0) process.exitCode = 1;
}

try {
  main();
} catch (error) {
  fail(error.message);
}
