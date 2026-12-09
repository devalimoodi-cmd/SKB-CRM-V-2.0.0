// ============================================================
// lib/env.mjs
// Single place that resolves the load-test environment.
// ------------------------------------------------------------
// Precedence: process.env  >  tools/load-tests/config/env.loadtest  >  defaults
// Nothing here may point at production: guards.mjs rejects the DB name that
// Backend/.env uses, and the suite only talks to 127.0.0.1:5100 by default.
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(here, "..", "..", "..");
export const BACKEND_DIR = path.join(ROOT, "Backend");
export const LOADTEST_DIR = path.join(ROOT, "tools", "load-tests");
export const ENV_FILE = path.join(LOADTEST_DIR, "config", "env.loadtest");
export const EXAMPLE_ENV_FILE = path.join(LOADTEST_DIR, "config", "env.loadtest.example");

export const requireFromBackend = createRequire(path.join(BACKEND_DIR, "package.json"));

// Locked target (see docs/load-tests/LOAD-TEST-PLAN.md §4)
export const EXPECTED_DB_NAME = "SKB-CRM-loadtest";
export const EXPECTED_PORT = 5100;
export const EXPECTED_BASE_URL = `http://127.0.0.1:${EXPECTED_PORT}`;

export function parseEnvFile(file) {
  if (!fs.existsSync(file)) return {};
  const dotenv = requireFromBackend("dotenv");
  return dotenv.parse(fs.readFileSync(file, "utf8"));
}

// The disposable test database normally lives on the same PostgreSQL cluster
// as the app, so reusing host/port/user/password avoids re-typing secrets.
// DB_NAME is deliberately NOT inherited — guards.mjs pins it to SKB-CRM-loadtest.
function backendCredentials() {
  const fromBackend = parseEnvFile(path.join(BACKEND_DIR, ".env"));
  return {
    DB_HOST: fromBackend.DB_HOST,
    DB_PORT: fromBackend.DB_PORT,
    DB_USER: fromBackend.DB_USER,
    DB_PASSWORD: fromBackend.DB_PASSWORD,
  };
}

function makeRunTag() {
  const iso = new Date().toISOString(); // 2026-11-18T16:42:35.489Z
  return `${iso.slice(0, 10).replace(/-/g, "")}-${iso.slice(11, 19).replace(/:/g, "")}`;
}

export const CURRENT_RUN_FILE = path.join(LOADTEST_DIR, ".run", "current.json");

// Downstream steps (seed, coverage, capacity, cleanup) must reuse the run id
// that preflight validated, otherwise fixtures and reports drift apart.
export function lastRunTag() {
  try {
    const current = JSON.parse(fs.readFileSync(CURRENT_RUN_FILE, "utf8"));
    return current.runId || null;
  } catch {
    return null;
  }
}

export function writeCurrentRun(payload) {
  fs.mkdirSync(path.dirname(CURRENT_RUN_FILE), { recursive: true });
  fs.writeFileSync(CURRENT_RUN_FILE, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

export function loadEnv(options = {}) {
  const envFile = options.envFile || ENV_FILE;
  const fromFile = parseEnvFile(envFile);
  const fromBackend = backendCredentials();

  const pick = (key, fallback) => {
    let value;
    if (process.env[key] !== undefined) value = process.env[key];
    else if (fromFile[key] !== undefined && fromFile[key] !== "") value = fromFile[key];
    else if (fromBackend[key] !== undefined && fromBackend[key] !== "") value = fromBackend[key];
    if (value === undefined || value === "") return fallback;
    return String(value).trim();
  };
  const num = (key, fallback) => {
    const value = Number(pick(key, String(fallback)));
    return Number.isFinite(value) ? value : fallback;
  };
  const flag = (key) => pick(key, "0") === "1";

  const explicitTag = pick("RUN_TAG", "");
  const runTag = explicitTag || (options.fresh ? makeRunTag() : lastRunTag() || makeRunTag());
  const port = num("PORT", EXPECTED_PORT);
  const baseUrl = pick("BASE_URL", `http://127.0.0.1:${port}`).replace(/\/$/, "");

  return {
    runTag,
    envFile,
    envFileFound: fs.existsSync(envFile),
    backendEnvFound: fs.existsSync(path.join(BACKEND_DIR, ".env")),
    baseUrl,
    port,
    db: {
      host: pick("DB_HOST", "127.0.0.1"),
      port: num("DB_PORT", 5432),
      user: pick("DB_USER", "postgres"),
      password: String(pick("DB_PASSWORD", "")),
      name: pick("DB_NAME", EXPECTED_DB_NAME),
    },
    seed: {
      portalUsers: num("PORTAL_USERS", 120),
      bulkCustomers: num("BULK_CUSTOMERS", 10000),
    },
    k6: { bin: pick("K6_BIN", "k6") },
    // OTP e2e code handed to k6 (`-e OTP_TEST_CODE=…`). Must equal the test
    // backend's LOGIN_OTP_TEST_CODE, which only the non-production testCode()
    // path honours — see start-test-backend.* and LOAD-TEST-PLAN.md (Batch 16).
    otpTestCode: pick("OTP_TEST_CODE", "111111"),
    paths: {
      root: ROOT,
      backend: BACKEND_DIR,
      loadtest: LOADTEST_DIR,
      runsDir: path.resolve(ROOT, pick("RUNS_DIR", "tools/load-tests/.run")),
      artifactsDir: path.resolve(ROOT, pick("ARTIFACTS_DIR", "docs/load-tests/reports")),
      uploadsDir: path.resolve(ROOT, pick("UPLOAD_DIR", "Backend/uploads")),
      privateDir: path.resolve(ROOT, pick("PRIVATE_DIR", "Backend/private/portal_documents")),
    },
    flags: {
      allowAnyTestDb: flag("LOADTEST_ALLOW_ANY_TEST_DB"),
      allowOtherPort: flag("LOADTEST_ALLOW_OTHER_PORT"),
      allowRemoteHost: flag("LOADTEST_ALLOW_REMOTE_HOST"),
      skipBackendProbe: flag("LOADTEST_SKIP_BACKEND_PROBE"),
    },
  };
}

export function runDir(env) {
  return path.join(env.paths.runsDir, env.runTag);
}

export function artifactDir(env) {
  return path.join(env.paths.artifactsDir, env.runTag);
}
