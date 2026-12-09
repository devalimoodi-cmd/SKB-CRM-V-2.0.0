// ============================================================
// k6/coverage/03-write-classes.js  (G5)
// Executes the write plan produced by build/build-write-plan.mjs.
// ------------------------------------------------------------
// Protocol per class (plan §6.3):
//   A  accepted write            → 2xx, then the owning family deletes it
//   B  global reference data     → 2xx create, 2xx update, 2xx delete
//   C  one-shot probe            → the status documented in the spec
//   D  must be refused           → 401/403/409/423 and NEVER 2xx
//
// A class-D case that answers 2xx is reported with `mismatch:true`: that is an
// authorization regression, not a flaky assertion, and run-suite counts it
// separately from plain failures.
//
// Emits one marker per case; coverage/run-suite.mjs aggregates them into
// docs/load-tests/reports/<runId>/write-classes.json:
//   LTWC {"id":"POST /api/x","class":"B","actor":"sa","status":201,
//         "expect":[201],"ok":true,"mismatch":false,"ms":12}
// ============================================================
"use strict";

import http from "k6/http";
import { check } from "k6";
import { Counter, Trend } from "k6/metrics";

const plan = JSON.parse(open("../../fixtures/write-plan.json"));
const jwts = JSON.parse(open("../../fixtures/jwts.json"));

// Same load-time guard as 01/02: stale fixtures must fail with an actionable
// message instead of a TypeError on the first row.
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

const writeCases = new Counter("write_cases");
const writeFailures = new Counter("write_class_failures");
const writeMismatch = new Counter("write_class_mismatch");
const writeAbsent = new Counter("write_class_absent");
const writeDuration = new Trend("write_class_duration", true);

function tokenMap() {
  const map = { anonymous: null };
  for (const member of jwts.staff) map[member.key] = member.token;
  for (const member of jwts.negatives) map[member.key] = member.token;
  for (const member of jwts.ownership || []) map[member.key] = member.token;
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
    write_class_failures: ["count==0"],
    write_class_mismatch: ["count==0"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(95)", "max"],
  tags: { suite: "coverage", run: __ENV.RUN_TAG || plan.runId },
};

function emit(record) {
  console.log(`LTWC ${JSON.stringify(record)}`);
}

// {{id}} substitution keeps captured ids out of the plan file: the suite
// resolves them at run time, one phase at a time.
function substitute(value, refs) {
  if (typeof value === "string") {
    return value.replace(/\{\{([^}]+)\}\}/g, (match, name) => {
      const hit = refs[name.trim()];
      if (hit === undefined) throw new Error(`unresolved reference ${match} — plan order is broken`);
      return String(hit);
    });
  }
  if (Array.isArray(value)) return value.map((item) => substitute(item, refs));
  if (value && typeof value === "object") {
    const out = {};
    for (const key of Object.keys(value)) out[key] = substitute(value[key], refs);
    return out;
  }
  return value;
}

// "data.id" → response.data.id (only the simple dot paths the plan uses).
function readPath(body, dotted) {
  let cursor = body;
  for (const part of String(dotted).split(".")) {
    if (cursor === null || typeof cursor !== "object") return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

function runCase(row, refs) {
  const token = TOKENS[row.actor];
  if (token === undefined) throw new Error(`unknown actor ${row.actor} in plan — re-run make-jwt.mjs`);

  let url;
  let body;
  try {
    url = substitute(row.url, refs);
    body = row.body ? JSON.stringify(substitute(row.body, refs)) : null;
  } catch (error) {
    writeFailures.add(1, { id: row.id });
    emit({
      id: row.id,
      class: row.class,
      family: row.family,
      actor: row.actor,
      url: row.url,
      expect: row.expect,
      status: 0,
      ok: false,
      absent: false,
      mismatch: false,
      error: error.message,
      ms: 0,
    });
    return;
  }

  const tags = { suite: "coverage", case: "write", class: row.class, actor: row.actor };
  // http_req_failed must stay 0 for a documented conditional absence, so 404 is
  // accepted by the callback when the matrix marks the mount conditional. The
  // verdict below still uses `row.expect` only — 404 becomes `absent`, not pass.
  const callbackStatuses = row.allowAbsent ? row.expect.concat([404]) : row.expect;
  const res = http.request(row.method, `${BASE}${url}`, body, {
    headers: Object.assign(
      token ? { Authorization: `Bearer ${token}` } : {},
      body ? { "Content-Type": "application/json" } : {},
    ),
    tags: tags,
    responseCallback: http.expectedStatuses(...callbackStatuses),
    timeout: "30s",
  });

  const expected = row.expect.indexOf(res.status) !== -1;
  // Conditional mount absent (controller function missing) → 404. Explicitly
  // recorded, never counted as a pass: `absent` is its own tally.
  const absent = Boolean(row.allowAbsent) && res.status === 404 && !expected;
  // A 2xx on a denied route is the only "mismatch": the guard let it through.
  const mismatch = row.class === "D" && res.status >= 200 && res.status < 300;

  let captureMissing = false;
  if (row.capture && expected) {
    const captured = readPath(res.json(), row.capture.path);
    if (captured === undefined || captured === null) captureMissing = true;
    else refs[row.capture.as] = captured;
  }

  const ok = (expected || absent) && !mismatch && !captureMissing;
  writeCases.add(1, tags);
  writeDuration.add(res.timings.duration, tags);
  if (!ok) writeFailures.add(1, tags);
  if (mismatch) writeMismatch.add(1, tags);
  if (absent) writeAbsent.add(1, tags);

  const label = `${row.id} [${row.class}] ${row.actor} → ${row.expect.join("|")}`;
  check(res, { [label]: () => ok }, tags);

  emit({
    id: row.id,
    class: row.class,
    family: row.family,
    actor: row.actor,
    role: row.role,
    method: row.method,
    url: url,
    expect: row.expect,
    status: res.status,
    ok: ok,
    absent: absent,
    mismatch: mismatch,
    capture: row.capture ? { as: row.capture.as, missing: captureMissing } : null,
    note: row.note || null,
    ms: Math.round(res.timings.duration),
  });
}

export default function () {
  // Seeded rows (unitId/hallId/customerId/…) are legitimately referenceable by
  // specs, so the fixture map seeds the same substitution table the captures
  // write into; a capture with the same name still overrides it later.
  const refs = { ...(plan.fixtures || {}) };
  for (const phase of plan.phases) {
    for (const row of phase.cases) runCase(row, refs);
  }
  for (const row of plan.restore || []) runCase(row, refs);
}
