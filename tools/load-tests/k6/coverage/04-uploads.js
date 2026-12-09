// ============================================================
// k6/coverage/04-uploads.js  (G5 — upload-flagged routes)
// ------------------------------------------------------------
// The 12 routes that `config/write-specs.mjs` delegates here (DELEGATED).
// They need multipart bodies, so they cannot ride the JSON plan of
// 03-write-classes.js; the table below is the executable form of DELEGATED and
// the script fails fast if the two ever drift.
//
// Residue policy: every case either deletes what it creates (documents chain)
// or writes a row that `cleanup.mjs` already sweeps (portal_requests by
// customer scope, users by the `lt<tag>_` prefix, visit_reports by customer).
//
// The OTP pair is different: `POST /api/portal/profile/mobile/confirm` really
// changes the profile mobile, so its case carries `after` steps that put the
// number back on the value `build-coverage-plan` read. The challenge rows are
// staged by the build (real rows, real code_hash) because the sandbox SMS host
// does not resolve here, and the code is the shared OTP_TEST_CODE constant.
// ============================================================
"use strict";

import http from "k6/http";
import { check } from "k6";
import { Counter, Trend } from "k6/metrics";

const plan = JSON.parse(open("../../fixtures/write-plan.json"));
const jwts = JSON.parse(open("../../fixtures/jwts.json"));
const F = plan.fixtures || {};

const BASE = (__ENV.BASE_URL || plan.baseUrl || "http://127.0.0.1:5100").replace(/\/$/, "");
const TAG = `lt${String(plan.runId).replace(/[^0-9]/g, "")}_`;

const uploadCases = new Counter("upload_cases");
const uploadFailures = new Counter("upload_failures");
const uploadDuration = new Trend("upload_duration", true);

function tokenMap() {
  const map = { anonymous: null };
  for (const member of jwts.staff) map[member.key] = member.token;
  for (const member of jwts.negatives) map[member.key] = member.token;
  if (jwts.portal && jwts.portal.length) map.c0001 = jwts.portal[0].token;
  return map;
}

const TOKENS = tokenMap();

// 1x1 transparent PNG — the smallest payload every image filter accepts.
const PNG_BYTES =
  "\x89PNG\r\n\x1a\n\x00\x00\x00\rIHDR\x00\x00\x00\x01\x00\x00\x00\x01\x08\x06\x00\x00\x00\x1f\x15\xc4\x89" +
  "\x00\x00\x00\nIDATx\x9cc\x00\x01\x00\x00\x05\x00\x01\r\n-\xb4\x00\x00\x00\x00IEND\xaeB`\x82";

const today = new Date().toISOString().slice(0, 10);

// The backend must run with LOGIN_OTP_TEST_CODE equal to this value; the
// service honours it only outside production (services/otpRules.testCode).
const OTP_TEST_CODE = __ENV.OTP_TEST_CODE || "111111";

// Every case: id (must match DELEGATED), method, url, actor, expect, and either
// `fields`/`files` (multipart) or `json` (plain JSON body).
const CASES = [
  {
    id: "POST /api/site-content/upload",
    method: "POST",
    url: "/api/site-content/upload",
    actor: "sa",
    expect: [201],
    files: { file: { name: "probe.png", mime: "image/png" } },
  },
  {
    id: "POST /api/portal/documents",
    method: "POST",
    url: "/api/portal/documents",
    actor: "c0001",
    expect: [200, 201],
    fields: { title: `${TAG}probe_document`, kind: "other" },
    files: { file: { name: "probe.png", mime: "image/png" } },
    capture: { as: "docId", paths: ["data.id", "data.document.id", "data.doc.id"] },
  },
  {
    id: "DELETE /api/portal/documents/:id",
    method: "DELETE",
    url: "/api/portal/documents/{{docId}}",
    actor: "c0001",
    expect: [200],
  },
  {
    id: "POST /api/portal/farm/requests",
    method: "POST",
    url: "/api/portal/farm/requests",
    actor: "c0001",
    expect: [200, 201],
    json: {
      request_type: "unit_update",
      payload: { unit_id: "{{unitId}}", unit_name: `${TAG}probe_unit_rename` },
    },
    capture: { as: "farmRequestId", paths: ["data.id", "data.request.id", "data.request_id"] },
  },
  {
    id: "POST /api/portal/farm/requests/:id/cancel",
    method: "POST",
    url: "/api/portal/farm/requests/{{farmRequestId}}/cancel",
    actor: "c0001",
    expect: [200],
  },
  {
    id: "PATCH /api/portal/profile",
    method: "PATCH",
    url: "/api/portal/profile",
    actor: "c0001",
    expect: [200],
    // Same-value write: the build records the current province, so the case
    // proves the route + whitelist without changing the profile.
    json: { province: "{{portalProvince}}" },
  },
  {
    // ⚠️ This case must run BEFORE the mobile/request case: createChallenge
    //    cancels every pending challenge of the same user+purpose before it
    //    creates its own (services/otpService.js:134), which would wipe the two
    //    staged rows below.
    id: "POST /api/portal/profile/mobile/confirm",
    method: "POST",
    url: "/api/portal/profile/mobile/confirm",
    actor: "c0001",
    expect: [200],
    // challenge_id comes from the build (a real pending row with a real hash).
    json: { challenge_id: "{{mobileChallengeId}}", code: OTP_TEST_CODE },
    // The write is real, so the route is exercised end to end: the follow-up
    // confirmation applies the second staged challenge and puts the profile back
    // on a known number. The round trip is mandatory because validateMobileChange
    // rejects a "change" to the current value — and it is what makes a second run
    // start exactly where the first one did.
    after: [
      {
        method: "POST",
        url: "/api/portal/profile/mobile/confirm",
        expect: [200],
        json: { challenge_id: "{{mobileRestoreChallengeId}}", code: OTP_TEST_CODE },
      },
    ],
  },
  {
    id: "POST /api/portal/profile/mobile/request",
    method: "POST",
    url: "/api/portal/profile/mobile/request",
    actor: "c0001",
    // 429 has two legitimate causes and both are the guard working: the sandbox
    // SMS host does not resolve in this environment (ENOTFOUND ⇒ createChallenge
    // → sms_failed ⇒ PORTAL_OTP_FAILED), and otpLimiter answers 429 as well.
    // 200/201 is what a reachable sink would return.
    expect: [200, 201, 429],
    note: "429 = sms_failed (sandbox host unreachable) or otpLimiter — both are the guard",
    json: { mobile_number: "{{portalMobile}}" },
  },
  {
    id: "POST /api/users/register",
    method: "POST",
    url: "/api/users/register",
    actor: "sa",
    expect: [200, 201],
    fields: {
      first_name: "lt",
      last_name: "probe",
      username: `${TAG}probe_upload_user`,
      email: `${TAG}probe_upload_user@loadtest.local`,
      mobile_number: "09120000002",
      password: "LoadTest!2345",
      role: "expert",
    },
    files: { profile_image: { name: "avatar.png", mime: "image/png" } },
  },
  {
    id: "PUT /api/users/:id",
    method: "PUT",
    url: "/api/users/{{probeUserId}}",
    actor: "sa",
    expect: [200],
    fields: { first_name: "lt", last_name: "probe-updated" },
    files: { profile_image: { name: "avatar.png", mime: "image/png" } },
  },
  {
    id: "POST /api/visit-reports",
    method: "POST",
    url: "/api/visit-reports",
    actor: "sa",
    expect: [200, 201],
    fields: {
      customer_id: "{{customerId}}",
      visit_date: today,
      report_text: `${TAG}probe_upload_visit`,
    },
    // multer is mounted as upload.array("files", 10); one entry is enough.
    files: { files: { name: "probe.png", mime: "image/png" } },
    // The controller answers { data: { reportId } } — not a full row.
    capture: {
      as: "visitReportId",
      paths: ["data.reportId", "data.id", "data.report.id", "data.visit_report.id"],
    },
  },
  {
    id: "PUT /api/visit-reports/:id",
    method: "PUT",
    url: "/api/visit-reports/{{visitReportId}}",
    actor: "sa",
    expect: [200],
    fields: {
      customer_id: "{{customerId}}",
      visit_date: today,
      report_text: `${TAG}probe_upload_visit_updated`,
    },
  },
];

// Every id of DELEGATED must appear in CASES; a route added to or removed from
// the plan therefore fails this script instead of quietly losing coverage.
function assertDelegatedCoverage() {
  const delegated = (plan.delegated || []).map((item) => item.id);
  if (!delegated.length) {
    throw new Error("write-plan.json has no `delegated` list — rebuild it first");
  }
  const mine = CASES.map((item) => item.id);
  const missing = delegated.filter((id) => mine.indexOf(id) === -1);
  const extra = mine.filter((id) => delegated.indexOf(id) === -1);
  if (missing.length || extra.length) {
    throw new Error(
      `04-uploads.js drifted from DELEGATED: missing=[${missing.join(", ")}] extra=[${extra.join(", ")}]`,
    );
  }
}

assertDelegatedCoverage();

function substitute(value, refs) {
  if (typeof value === "string") {
    return value.replace(/\{\{([^}]+)\}\}/g, (match, name) => {
      const hit = refs[name.trim()];
      if (hit === undefined) throw new Error(`unresolved reference ${match}`);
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

function readPath(body, dotted) {
  let cursor = body;
  for (const part of String(dotted).split(".")) {
    if (cursor === null || typeof cursor !== "object") return undefined;
    cursor = cursor[part];
  }
  return cursor;
}

export const options = {
  vus: 1,
  iterations: 1,
  maxDuration: "10m",
  thresholds: {
    "http_req_failed{suite:uploads}": ["rate==0"],
    "checks{suite:uploads}": ["rate==1"],
    upload_failures: ["count==0"],
  },
  summaryTrendStats: ["avg", "min", "med", "p(95)", "max"],
  tags: { suite: "uploads", run: __ENV.RUN_TAG || plan.runId },
};

function emit(record) {
  console.log(`LTUP ${JSON.stringify(record)}`);
}

function buildBody(row, refs) {
  if (row.json) {
    return {
      body: JSON.stringify(substitute(row.json, refs)),
      headers: { "Content-Type": "application/json" },
    };
  }
  const body = {};
  for (const key of Object.keys(row.fields || {})) body[key] = substitute(row.fields[key], refs);
  for (const key of Object.keys(row.files || {})) {
    const file = row.files[key];
    body[key] = http.file(PNG_BYTES, file.name, file.mime);
  }
  // Content-Type is left to k6: it sets multipart/form-data + boundary.
  return { body, headers: {} };
}

// One HTTP call. Throws on a plan bug (unknown actor) and returns { error } for
// an unresolvable {{ref}}, so the caller can still emit a record for it.
function perform(row, refs) {
  const token = TOKENS[row.actor];
  if (token === undefined) throw new Error(`unknown actor ${row.actor} in upload plan`);

  let url;
  let payload;
  try {
    url = substitute(row.url, refs);
    payload = buildBody(row, refs);
  } catch (error) {
    return { url: row.url, error: error.message };
  }

  const headers = Object.assign({ Authorization: `Bearer ${token}` }, payload.headers);
  const res = http.request(row.method, `${BASE}${url}`, payload.body, {
    headers,
    tags: { suite: "uploads", case: "upload", actor: row.actor },
    responseCallback: http.expectedStatuses(...row.expect),
    timeout: "60s",
  });
  return { url, res };
}

function jsonOf(res) {
  try {
    return res.json();
  } catch (error) {
    return null;
  }
}

// Reads row.capture (candidate path list) and stores the value for later rows.
function captureOf(row, res, refs) {
  if (!row.capture) return null;
  const json = jsonOf(res);
  let captured;
  for (const candidate of row.capture.paths) {
    captured = readPath(json, candidate);
    if (captured !== undefined && captured !== null) break;
  }
  const missing = captured === undefined || captured === null;
  if (!missing) refs[row.capture.as] = captured;
  return { as: row.capture.as, missing };
}

// A 400 PORTAL_OTP_INVALID on the confirm route is an environment problem: the
// backend was started without LOGIN_OTP_TEST_CODE (or with a different value
// than OTP_TEST_CODE). Report it as such instead of a bare "400".
function environmentNote(row, res) {
  if (String(row.id || "").indexOf("/profile/mobile/confirm") === -1) return null;
  if (res.status !== 400) return null;
  const body = jsonOf(res);
  if (body && body.code === "PORTAL_OTP_INVALID") {
    return `PORTAL_OTP_INVALID — the test backend must run with LOGIN_OTP_TEST_CODE=${OTP_TEST_CODE}`;
  }
  return null;
}

function runCase(row, refs) {
  const tags = { suite: "uploads", case: "upload", actor: row.actor };
  const main = perform(row, refs);
  const steps = [];
  let status = 0;
  let ms = 0;
  let capture = null;
  let ok;
  let error = null;

  if (main.error) {
    ok = false;
    error = main.error;
  } else {
    status = main.res.status;
    ms = Math.round(main.res.timings.duration);
    const expected = row.expect.indexOf(status) !== -1;
    capture = captureOf(row, main.res, refs);
    ok = expected && !(capture && capture.missing);
    if (!expected) error = environmentNote(row, main.res);
    else if (capture && capture.missing) error = `capture ${capture.as} missing from response`;
    // Follow-up steps run only when the route under test actually succeeded, so
    // a failed case can never leave a half-applied change behind.
    if (ok) {
      for (const step of row.after || []) {
        // Steps inherit the case actor: they are the same user finishing the
        // chain, and a missing actor would throw inside perform().
        const stepRow = Object.assign({ actor: row.actor }, step);
        const out = perform(stepRow, refs);
        const stepRecord = { url: step.url, expect: step.expect, status: 0, ok: false };
        if (out.error) {
          stepRecord.error = out.error;
        } else {
          stepRecord.status = out.res.status;
          stepRecord.ms = Math.round(out.res.timings.duration);
          stepRecord.ok = step.expect.indexOf(stepRecord.status) !== -1;
          if (stepRecord.ok && stepRow.capture) {
            const got = captureOf(stepRow, out.res, refs);
            stepRecord.capture = got;
            if (got.missing) stepRecord.ok = false;
          }
        }
        steps.push(stepRecord);
        if (!stepRecord.ok) {
          ok = false;
          error =
            `follow-up ${step.url} → ${stepRecord.status}` +
            `${stepRecord.error ? ` (${stepRecord.error})` : ""}`;
        }
      }
    }
  }

  uploadCases.add(1, tags);
  uploadDuration.add(ms, tags);
  if (!ok) uploadFailures.add(1, tags);

  const label = `${row.id} [${row.actor}] expect ${row.expect.join("|")}`;
  // The follow-up responses are covered by the http_req_failed threshold, so one
  // check per case stays enough (and keeps `checks` == cases, as before).
  if (main.res) check(main.res, { [label]: () => ok }, tags);

  const record = {
    id: row.id,
    actor: row.actor,
    method: row.method,
    url: main.url || row.url,
    expect: row.expect,
    status,
    ok,
    absent: false,
    capture,
    ms,
  };
  if (row.note) record.note = row.note;
  if (steps.length) record.steps = steps;
  if (error) record.error = error;
  emit(record);
}

export default function () {
  const refs = {
    customerId: F.customerId,
    unitId: F.unitId,
    hallId: F.hallId,
    probeUserId: F.probeUserId,
    portalProvince: F.portalProvince,
    portalMobile: F.portalMobile,
    portalMobileAlt: F.portalMobileAlt,
    mobileChallengeId: F.mobileChallengeId,
    mobileRestoreChallengeId: F.mobileRestoreChallengeId,
  };
  let executed = 0;
  for (const row of CASES) {
    // A runtime exception inside one case must never truncate the table: k6
    // would end the iteration silently and the suite would report a smaller
    // "cases" count with exit 0 (that is exactly how the missing `actor` on the
    // follow-up steps hid 6 of 12 cases). Any throw becomes a failed case.
    try {
      runCase(row, refs);
    } catch (error) {
      uploadFailures.add(1, { id: row.id });
      emit({
        id: row.id,
        actor: row.actor,
        method: row.method,
        url: row.url,
        expect: row.expect,
        status: 0,
        ok: false,
        absent: false,
        capture: null,
        ms: 0,
        error: `exception: ${error.message}`,
      });
    }
    executed += 1;
  }
  // One extra assertion so a truncated table can never look green.
  const coverageLabel = "all " + CASES.length + " cases executed";
  check(null, { [coverageLabel]: () => executed === CASES.length }, { suite: "uploads" });
}
