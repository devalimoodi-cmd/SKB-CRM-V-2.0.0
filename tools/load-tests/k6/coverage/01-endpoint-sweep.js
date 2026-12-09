// ============================================================
// k6/coverage/01-endpoint-sweep.js  (G4)
// Calls all 138 executed GET endpoints exactly once, in matrix order.
// ------------------------------------------------------------
// Inputs (generated, never hand-edited):
//   fixtures/coverage-plan.json — built by build/build-coverage-plan.mjs
//   fixtures/jwts.json          — built by setup/make-jwt.mjs
//
// Per-endpoint output is a single marker line on stdout that
// coverage/run-sweep.mjs parses into docs/load-tests/reports/<runId>/coverage.json:
//   LTCOV {"id":"GET /api/...","actor":"sa","status":200,"expect":[200],
//          "ok":true,"hash":"1f2a3b4c","shape":"{success:boolean,...}","ms":37}
//
// Every request declares its acceptable statuses through
// http.expectedStatuses(), so `http_req_failed{suite:coverage}` is 0 only when
// *every* endpoint behaved as the matrix predicts — one gate for all of it.
// ============================================================
"use strict";

import http from "k6/http";
import { check } from "k6";
import { Counter, Trend } from "k6/metrics";

const plan = JSON.parse(open("../../fixtures/coverage-plan.json"));
const jwts = JSON.parse(open("../../fixtures/jwts.json"));

// Fail at load time, with an actionable message, when fixtures/jwts.json is a
// pre-schema-2 file (or belongs to another run). Without this the first
// request dies inside tokenMap with "Cannot convert undefined or null to
// object", which says nothing about what to fix.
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

const sweepRequests = new Counter("coverage_requests");
const sweepFailures = new Counter("coverage_failures");
const sweepDuration = new Trend("coverage_duration", true);

function tokenMap() {
  const map = { anonymous: null };
  for (const member of jwts.staff || []) map[member.key] = member.token;
  for (const member of jwts.negatives || []) map[member.key] = member.token;
  for (const member of jwts.ownership || []) map[member.key] = member.token;
  for (const [name, token] of Object.entries(jwts.invalid || {})) map[name] = token;
  if (jwts.portal && jwts.portal.length) map.c0001 = jwts.portal[0].token;
  return map;
}

const TOKENS = tokenMap();

export const options = {
  vus: 1,
  iterations: 1,
  // The sweep is functional, not load: it must be sequential and complete.
  maxDuration: "10m",
  thresholds: {
    "http_req_failed{suite:coverage}": ["rate==0"],
    "checks{suite:coverage}": ["rate==1"],
    coverage_failures: ["count==0"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(95)", "p(99)", "max"],
  tags: { suite: "coverage", run: __ENV.RUN_TAG || plan.runId },
};

// Structural fingerprint: key names + value types, array element shape,
// depth-capped. Ids, dates and counts deliberately collapse to their type so
// only structural drift changes the hash.
//
// Arrays fingerprint the *set* of element shapes, not just element 0: seeded
// rows share created_at to the millisecond, so list endpoints return ties in an
// arbitrary order and "who happens to be first" must not change the hash
// (nullable presence fields such as last_seen_at differ per row).
function shapeOf(value, depth) {
  const level = depth || 0;
  if (value === null) return "null";
  if (Array.isArray(value)) {
    if (level > 5) return "array";
    if (!value.length) return "array<empty>";
    const shapes = {};
    for (const item of value) shapes[shapeOf(item, level + 1)] = true;
    return `array<${Object.keys(shapes).sort().join("|")}>`;
  }
  const type = typeof value;
  if (type !== "object") return type === "string" ? "string" : type;
  if (level > 5) return "object";
  const keys = Object.keys(value).sort();
  return `{${keys.map((key) => `${key}:${shapeOf(value[key], level + 1)}`).join(",")}}`;
}

function fnv1a(text) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < text.length; index++) {
    hash ^= text.charCodeAt(index);
    hash = Math.imul(hash, 0x01000193);
  }
  return (hash >>> 0).toString(16).padStart(8, "0");
}

function fingerprint(res) {
  const contentType = String(res.headers["Content-Type"] || "").split(";")[0].trim().toLowerCase();
  if (contentType.indexOf("json") !== -1) {
    try {
      const shape = shapeOf(JSON.parse(res.body));
      return { contentType: contentType, shape: shape, hash: fnv1a(shape) };
    } catch (error) {
      return { contentType: contentType, shape: "<unparsable-json>", hash: fnv1a("<unparsable-json>") };
    }
  }
  // Binary/HTML bodies: hash structure by content type + emptiness, not bytes.
  const shape = `${contentType || "<none>"}:${String(res.body || "").length ? "non-empty" : "empty"}`;
  return { contentType: contentType, shape: shape, hash: fnv1a(shape) };
}

function emit(record) {
  console.log(`LTCOV ${JSON.stringify(record)}`);
}

export default function () {
  for (const entry of plan.entries) {
    const token = TOKENS[entry.actor];
    const params = {
      headers: token ? { Authorization: `Bearer ${token}` } : {},
      tags: { suite: "coverage", endpoint: entry.id, actor: entry.actor },
      responseCallback: http.expectedStatuses(...entry.expect),
      timeout: "30s",
    };

    const res = http.get(`${BASE}${entry.url}`, params);
    const status = res.status;
    const ok = entry.expect.indexOf(status) !== -1;
    const print = fingerprint(res);

    sweepRequests.add(1, { endpoint: entry.id });
    sweepDuration.add(res.timings.duration, { endpoint: entry.id });
    if (!ok) sweepFailures.add(1, { endpoint: entry.id });

    check(
      res,
      { [`${entry.id} → ${entry.expect.join("|")}`]: () => ok },
      { suite: "coverage", endpoint: entry.id },
    );

    emit({
      id: entry.id,
      module: entry.module,
      actor: entry.actor,
      url: entry.url,
      expect: entry.expect,
      status: status,
      ok: ok,
      hash: print.hash,
      shape: print.shape,
      contentType: print.contentType,
      ms: Math.round(res.timings.duration),
      error: res.error || null,
    });
  }
}
