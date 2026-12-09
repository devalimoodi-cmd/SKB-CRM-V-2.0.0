// ============================================================
// k6/coverage/02-role-matrix.js  (G5)
// Role × endpoint authorization grid + the 7 negative cases (plan §6.2).
// ------------------------------------------------------------
// Inputs:
//   fixtures/role-matrix-plan.json — build/build-role-matrix-plan.mjs
//   fixtures/jwts.json             — setup/make-jwt.mjs
//
// Emits one marker line per case; coverage/run-suite.mjs aggregates them into
// docs/load-tests/reports/<runId>/role-matrix.json:
//   LTRM {"case":"access","id":"GET /api/x","role":"customer","status":403,
//         "expect":[403],"ok":true,"ms":8}
//
// `crossTenantLeaks` (plan §8) counts any 200 on neg7: pairA must never be able
// to read pairB's row, and a 200 there is an immediate run failure.
// ============================================================
"use strict";

import http from "k6/http";
import { check } from "k6";
import { Counter, Trend } from "k6/metrics";

const plan = JSON.parse(open("../../fixtures/role-matrix-plan.json"));
const jwts = JSON.parse(open("../../fixtures/jwts.json"));

// Same load-time guard as 01-endpoint-sweep.js: a legacy token file must fail
// with "re-run make-jwt", not with a TypeError on the first row.
function assertJwtFixtures(fixture, planRunId) {
  if (!fixture || typeof fixture !== "object" || fixture.schemaVersion !== 2) {
    throw new Error(
      `fixtures/jwts.json has schema ${fixture && fixture.schemaVersion} — run: node tools/load-tests/setup/make-jwt.mjs`,
    );
  }
  for (const key of ["staff", "negatives", "ownership", "portal", "invalid"]) {
    if (!fixture[key]) {
      throw new Error(`fixtures/jwts.json: ${key} missing — run: node tools/load-tests/setup/make-jwt.mjs`);
    }
  }
  if (fixture.runId !== planRunId) {
    throw new Error(`stale tokens: jwts=${fixture.runId} plan=${planRunId} — run: node tools/load-tests/setup/make-jwt.mjs`);
  }
}

assertJwtFixtures(jwts, plan.runId);

const BASE = (__ENV.BASE_URL || plan.baseUrl || "http://127.0.0.1:5100").replace(/\/$/, "");

const matrixCases = new Counter("role_matrix_cases");
const matrixFailures = new Counter("role_matrix_failures");
const crossTenantLeaks = new Counter("cross_tenant_leaks");
const matrixDuration = new Trend("role_matrix_duration", true);

function tokenMap() {
  const map = { anonymous: null };
  for (const member of jwts.staff) map[member.key] = member.token;
  for (const member of jwts.negatives) map[member.key] = member.token;
  for (const member of jwts.ownership || []) map[member.key] = member.token;
  for (const [name, token] of Object.entries(jwts.invalid || {})) map[name] = token;
  if (jwts.portal && jwts.portal.length) map.c0001 = jwts.portal[0].token;
  return map;
}

const TOKENS = tokenMap();

export const options = {
  vus: 1,
  iterations: 1,
  maxDuration: "15m",
  thresholds: {
    "http_req_failed{suite:coverage}": ["rate==0"],
    "checks{suite:coverage}": ["rate==1"],
    role_matrix_failures: ["count==0"],
    cross_tenant_leaks: ["count==0"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(95)", "max"],
  tags: { suite: "coverage", run: __ENV.RUN_TAG || plan.runId },
};

function emit(record) {
  console.log(`LTRM ${JSON.stringify(record)}`);
}

export default function () {
  const rows = plan.access.concat(plan.negatives);
  for (const row of rows) {
    const token = TOKENS[row.actor];
    const tags = { suite: "coverage", case: row.case, actor: row.actor };
    const res = http.get(`${BASE}${row.url}`, {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      tags: tags,
      responseCallback: http.expectedStatuses(...row.expect),
      timeout: "30s",
    });

    const ok = row.expect.indexOf(res.status) !== -1;
    matrixCases.add(1, tags);
    matrixDuration.add(res.timings.duration, tags);
    if (!ok) matrixFailures.add(1, tags);

    const leak = Boolean(row.crossTenant) && res.status === 200;
    if (leak) crossTenantLeaks.add(1, tags);

    const label = row.case === "access" ? `${row.id} as ${row.role}` : `${row.case} ${row.name}`;
    check(res, { [`${label} → ${row.expect.join("|")}`]: () => ok && !leak }, tags);

    emit({
      case: row.case,
      name: row.name || null,
      id: row.id || null,
      role: row.role || null,
      actor: row.actor,
      url: row.url,
      expect: row.expect,
      status: res.status,
      ok: ok,
      leak: leak,
      ms: Math.round(res.timings.duration),
    });
  }
}
