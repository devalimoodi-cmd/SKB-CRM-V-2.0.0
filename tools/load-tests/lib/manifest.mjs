// ============================================================
// lib/manifest.mjs
// One writer for docs/load-tests/reports/<runId>/manifest.json.
// ------------------------------------------------------------
// Every step (preflight, seed, sweep, role matrix, writes, uploads,
// journeys, capacity, analysis, cleanup) records what it produced here, so a
// run can be audited — and compared with another run — from a single file.
//
// Rules that keep it trustworthy:
//   * planned artifacts are declared by preflight, so a skipped gate shows up
//     as `missing`, not as silence;
//   * `thresholdsHash` is the sha256 of config/thresholds.mjs, so two runs are
//     only compared when the same numbers were in force;
//   * writes are read-modify-write through a temp file (no half-written JSON);
//   * bookkeeping never throws: a missing manifest must not fail a k6 run.
// ============================================================
"use strict";

import crypto from "node:crypto";
import fs from "node:fs";
import path from "node:path";
import { artifactDir, LOADTEST_DIR } from "./env.mjs";
import { THRESHOLDS } from "../config/thresholds.mjs";

// Artifact names the final report is assembled from (plan §10).
export const PLANNED_ARTIFACTS = Object.freeze({
  preflight: "preflight.json",
  verifyFixtures: "verify-fixtures.json",
  jwtsMeta: "jwts.meta.json",
  coverage: "coverage.json",
  golden: "golden.json",
  roleMatrix: "role-matrix.json",
  writeClasses: "write-classes.json",
  uploads: "uploads.json",
  journeys: "journeys.json",
  capacity: "capacity.json",
  analysis: "analysis.json",
  cleanup: "cleanup.json",
});

// Steps whose artifact must exist for a run to be accepted (plan §13).
// `golden` is absent on re-runs by design: it is compared, not regenerated.
export const REQUIRED_ARTIFACTS = Object.freeze([
  "preflight",
  "verifyFixtures",
  "coverage",
  "roleMatrix",
  "writeClasses",
  "uploads",
  "journeys",
  "capacity",
  "analysis",
  "cleanup",
]);

// Dataset S is `portal120-bulk10k`; the name is derived so a different --count
// can never leave a stale label behind (10000 → 10k, 500 → 500).
export function datasetName(portalUsers, bulkCustomers = 0) {
  const base = `portal${portalUsers}`;
  if (!bulkCustomers) return base;
  const scaled = bulkCustomers >= 1000 ? `${bulkCustomers / 1000}k` : String(bulkCustomers);
  return `${base}-bulk${scaled}`;
}

export function manifestFile(env) {
  return path.join(artifactDir(env), "manifest.json");
}

export function readManifest(env) {
  const file = manifestFile(env);
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, "utf8"));
}

export function writeManifest(env, manifest) {
  const file = manifestFile(env);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const body = `${JSON.stringify(manifest, null, 2)}\n`;
  const tmp = `${file}.tmp`;
  fs.writeFileSync(tmp, body, "utf8");
  fs.renameSync(tmp, file);
  return file;
}

// sha256 of the threshold file: any edit invalidates run-to-run comparison.
export function thresholdsHash(file = path.join(LOADTEST_DIR, "config", "thresholds.mjs")) {
  return crypto.createHash("sha256").update(fs.readFileSync(file)).digest("hex");
}

export function thresholdsMeta() {
  return {
    hash: thresholdsHash(),
    revision: THRESHOLDS.revision,
    status: THRESHOLDS.status,
    gate: Boolean(THRESHOLDS.gate),
    file: "tools/load-tests/config/thresholds.mjs",
  };
}

// Read-modify-write. Returns the manifest that was written, or null when the
// run has no manifest yet — callers treat null as "bookkeeping skipped".
export function updateManifest(env, mutate) {
  let manifest;
  try {
    manifest = readManifest(env);
  } catch (error) {
    console.warn(`[manifest] unreadable (${error.message}) — bookkeeping skipped`);
    return null;
  }
  if (!manifest) return null;

  let next;
  try {
    next = mutate(manifest) || manifest;
  } catch (error) {
    console.warn(`[manifest] update failed (${error.message}) — bookkeeping skipped`);
    return null;
  }
  if (next !== manifest) {
    // A replacement object still needs the same run identity.
    next.runId = next.runId || manifest.runId;
    next.runTag = next.runTag || manifest.runTag;
  }
  next.schemaVersion = next.schemaVersion || 1;
  next.updatedAt = new Date().toISOString();
  try {
    writeManifest(env, next);
  } catch (error) {
    console.warn(`[manifest] write failed (${error.message}) — bookkeeping skipped`);
    return null;
  }
  return next;
}

// Record the outcome of one step: `steps[key]` carries status + counts,
// `artifacts[key]` carries the file it produced.
// `status` is optional and reserved for lifecycle transitions (preflight-ok,
// seeded, verified, cleaned, analysis-ok). Per-step pass/fail lives in
// `steps[key].ok`, so a re-run that goes green cannot leave a stale
// "<step>-failed" status behind.
export function recordStep(env, key, patch = {}) {
  return updateManifest(env, (manifest) => {
    const { artifact, status, ...rest } = patch;
    manifest.steps = manifest.steps || {};
    manifest.steps[key] = { ...(manifest.steps[key] || {}), ...rest };
    if (artifact) {
      manifest.artifacts = { ...(manifest.artifacts || {}), [key]: artifact };
    }
    if (status) manifest.status = status;
    return manifest;
  });
}

// Point at a file without recording a step (used by make-jwt for jwts.meta.json).
export function recordArtifact(env, key, file) {
  return updateManifest(env, (manifest) => {
    manifest.artifacts = { ...(manifest.artifacts || {}), [key]: file };
    return manifest;
  });
}

// Which of the planned artifacts exist right now (used by analysis).
export function artifactStatus(env, manifest = readManifest(env)) {
  const dir = artifactDir(env);
  const artifacts = (manifest && manifest.artifacts) || {};
  const entries = {};
  for (const [key, file] of Object.entries(PLANNED_ARTIFACTS)) {
    const recorded = artifacts[key] || null;
    const name = recorded || file;
    entries[key] = {
      file: name,
      recorded: Boolean(recorded),
      present: fs.existsSync(path.join(dir, name)),
      required: REQUIRED_ARTIFACTS.includes(key),
    };
  }
  return entries;
}
