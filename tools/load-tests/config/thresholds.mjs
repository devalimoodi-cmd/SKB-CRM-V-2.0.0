// ============================================================
// config/thresholds.mjs
// PROVISIONAL thresholds (decision D-thresholds / correction #9).
// ------------------------------------------------------------
// These are NOT a CI gate. The reporting runner executes k6 with
// `--no-thresholds` and records breaches as observations, because a
// fresh test database has no calibrated baseline yet (docs/LOAD-TEST-
// RESULTS.md holds the previous manual baseline).
//
// Calibration rule: after 3 consecutive stable `load` runs on a fixed
// dataset (portal120-bulk10k), replace the provisional numbers and bump
// `revision`. Any change to thresholds must be recorded in meta.json so
// two runs are only compared when thresholdsHash matches.
// ============================================================
"use strict";

export const THRESHOLDS = {
  status: "provisional",
  revision: 1,
  calibratedFrom: "docs/LOAD-TEST-RESULTS.md (manual baseline) + smoke warmup",
  gate: false,
  rules: {
    // global
    http_req_failed: ["rate<0.01"],
    http_req_duration: ["p(95)<600", "p(99)<1500"],
    // per journey / page
    "http_req_duration{scenario:dashboard}": ["p(95)<500", "p(99)<1200"],
    "http_req_duration{scenario:portal}": ["p(95)<700", "p(99)<1500"],
    "http_req_duration{scenario:public}": ["p(95)<250"],
    // coverage suites must be perfectly clean (these ARE gating for coverage)
    "http_req_failed{suite:coverage}": ["rate==0"],
    "checks{suite:coverage}": ["rate==1"],
    // capacity health
    dropped_iterations: ["count<50"],
  },
  // Hard invariants that are always gating, independent of calibration
  invariants: {
    dbRowsLeftAfterCleanup: 0,
    filesLeftAfterCleanup: 0,
    untestedEndpoints: 0,
    unexplainedSkips: 0,
    crossTenantLeaks: 0,
    writeClassMismatch: 0,
  },
};

export const CAPACITY_ONLY = [
  "http_req_duration",
  "dropped_iterations",
];

export default THRESHOLDS;
