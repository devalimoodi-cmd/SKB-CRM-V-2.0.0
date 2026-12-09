// ============================================================
// lib/guards.mjs
// Hard safety gates. Every entry point (preflight, seed, cleanup, k6 setup,
// collectors) calls assertSafeTarget() before touching anything.
// ------------------------------------------------------------
// Rules (docs/load-tests/LOAD-TEST-PLAN.md §4):
//   1. DB name must be exactly SKB-CRM-loadtest.
//   2. DB name must differ from Backend/.env DB_NAME (production).
//   3. Base URL must be loopback on port 5100.
//   4. Run tag must be filesystem/ID safe and present in every fixture name.
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { BACKEND_DIR, EXPECTED_DB_NAME, EXPECTED_PORT } from "./env.mjs";

const RUN_TAG_PATTERN = /^\d{8}-\d{6}$/;

export function productionDbName() {
  const envPath = path.join(BACKEND_DIR, ".env");
  if (!fs.existsSync(envPath)) return null;
  const match = /^\s*DB_NAME\s*=\s*(.+)$/m.exec(fs.readFileSync(envPath, "utf8"));
  if (!match) return null;
  return match[1].trim().replace(/^["']|["']$/g, "");
}

export function assertRunTag(runTag) {
  if (!RUN_TAG_PATTERN.test(runTag)) {
    throw new Error(`Invalid run tag "${runTag}" — expected yyyymmdd-hhmmss`);
  }
}

/**
 * @returns {{errors: string[], warnings: string[]}}
 */
export function checkSafeTarget(env) {
  const errors = [];
  const warnings = [];

  const prod = productionDbName();
  if (prod && env.db.name === prod) {
    errors.push(`refusing to run: DB_NAME "${env.db.name}" is the production database from Backend/.env`);
  }
  if (env.db.name !== EXPECTED_DB_NAME) {
    if (!env.flags.allowAnyTestDb) {
      errors.push(`DB_NAME must be exactly "${EXPECTED_DB_NAME}" (got "${env.db.name}")`);
    } else if (!/loadtest/i.test(env.db.name)) {
      errors.push(`LOADTEST_ALLOW_ANY_TEST_DB=1 but "${env.db.name}" does not contain "loadtest"`);
    } else {
      warnings.push(`non-standard test database "${env.db.name}" (allowed explicitly)`);
    }
  }

  let url;
  try {
    url = new URL(env.baseUrl);
  } catch {
    errors.push(`BASE_URL is not a valid URL: "${env.baseUrl}"`);
  }
  if (url) {
    const loopback = ["127.0.0.1", "localhost", "::1"].includes(url.hostname);
    if (!loopback && !env.flags.allowRemoteHost) {
      errors.push(`BASE_URL host "${url.hostname}" is not loopback (set LOADTEST_ALLOW_REMOTE_HOST=1 to override)`);
    }
    if (Number(url.port) !== EXPECTED_PORT && !env.flags.allowOtherPort) {
      errors.push(`BASE_URL port must be ${EXPECTED_PORT} (got "${url.port || "default"}")`);
    }
  }

  if (env.seed.portalUsers > 1000) {
    warnings.push(`PORTAL_USERS=${env.seed.portalUsers} is large for dataset S (expected 120)`);
  }
  if (env.seed.bulkCustomers > 50000) {
    warnings.push(`BULK_CUSTOMERS=${env.seed.bulkCustomers} is large for dataset S (expected 10000)`);
  }
  return { errors, warnings };
}

export function assertSafeTarget(env) {
  assertRunTag(env.runTag);
  const { errors } = checkSafeTarget(env);
  if (errors.length) {
    throw new Error(`Unsafe load-test target:\n - ${errors.join("\n - ")}`);
  }
}

// Every fixture the suite creates carries the run tag so cleanup can be
// scoped by name even when a foreign key chain is broken.
export function tagged(env, suffix) {
  return `lt${env.runTag.replace("-", "")}_${suffix}`;
}

export function warnOnStrayUploads(env) {
  const warnings = [];
  const strayDir = path.join(env.paths.uploadsDir, "customer_undefined");
  if (fs.existsSync(strayDir)) {
    warnings.push(
      `stray upload directory found: ${strayDir} — multipart field order regression (customer_id/visit_date must precede files)`,
    );
  }
  if (!fs.existsSync(env.paths.uploadsDir)) warnings.push(`uploads dir missing: ${env.paths.uploadsDir}`);
  if (!fs.existsSync(env.paths.privateDir)) warnings.push(`private dir missing: ${env.paths.privateDir}`);
  return warnings;
}
