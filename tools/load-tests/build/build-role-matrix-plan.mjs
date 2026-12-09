#!/usr/bin/env node
// ============================================================
// build/build-role-matrix-plan.mjs  (G5, step 1)
// Emits the executable plan for k6/coverage/02-role-matrix.js:
//   access[]    — every executed GET × 6 actors, expectation from the matrix
//   negatives[] — the 7 lockout/ownership cases from plan §6.2
// ------------------------------------------------------------
// Only GETs are exercised here. Writes are covered by 03-write-classes with
// their own create→read→delete protocol, so the role grid cannot mutate data.
//
// Self-scoped GETs (authorizeSelfOr) are called with another staff member's id
// for roles that are not in the allowed list, so the grid verifies the
// cross-user 403 instead of the always-200 "read my own row" path.
//
// Usage: node tools/load-tests/build/build-role-matrix-plan.mjs
// Output: tools/load-tests/fixtures/role-matrix-plan.json
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { loadEnv, LOADTEST_DIR, ROOT } from "../lib/env.mjs";
import { assertSafeTarget } from "../lib/guards.mjs";
import { withPg } from "../lib/pg.mjs";

const env = loadEnv();
assertSafeTarget(env);

const PLAN_FILE = path.join(LOADTEST_DIR, "fixtures", "coverage-plan.json");
const OUT_FILE = path.join(LOADTEST_DIR, "fixtures", "role-matrix-plan.json");

const ACTORS = [
  { actor: "anonymous", role: "anonymous" },
  { actor: "sa", role: "super_admin" },
  { actor: "ad", role: "admin" },
  { actor: "sub", role: "sub_admin" },
  { actor: "ex1", role: "expert" },
  { actor: "c0001", role: "customer" },
];

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function statusesFor(wanted, entry) {
  // Matrix expectations are numbers for 401/403/404 and the string "2xx" for
  // success, so compare numerically instead of by string identity.
  const code = Number(wanted);
  if (code === 401 || code === 403 || code === 404) return [code];
  // 2xx: unresolved ids, conditional mounts and empty tables (hall_hygiene,
  // flock_completions, ...) may legitimately 404 — the coverage plan already
  // resolved that per endpoint, so reuse its tolerance instead of duplicating
  // the dataset checks here.
  const list = [200];
  if (String(entry.url).indexOf(String(999999999)) !== -1 || entry.conditional) list.push(404);
  if (Array.isArray(entry.expect) && entry.expect.includes(404)) list.push(404);
  return [...new Set(list)];
}

function accessGrid(coveragePlan, matrix, ids) {
  const byId = new Map(matrix.endpoints.map((endpoint) => [endpoint.id, endpoint]));
  const rows = [];
  for (const entry of coveragePlan.entries) {
    const endpoint = byId.get(entry.id);
    if (!endpoint) continue;
    for (const { actor, role } of ACTORS) {
      const wanted = (endpoint.access && endpoint.access.expect && endpoint.access.expect[role]) || "2xx";
      rows.push({
        case: "access",
        id: entry.id,
        url: urlForActor(entry, endpoint, role, ids),
        actor,
        role,
        expect: statusesFor(wanted, entry),
      });
    }
  }
  return rows;
}

// authorizeSelfOr(...ROLES) lets a user read their own row even when the role
// is not in the allowed list. The coverage plan always points :id at ex1's own
// user id, which would return 200 for ex1 — and the matrix expects 403. Swap in
// another staff id for those actors so the grid checks the cross-user denial
// instead of the self path.
function urlForActor(entry, endpoint, role, ids) {
  const scope = (endpoint.guards && endpoint.guards.scope) || [];
  if (!scope.includes("selfOrRole")) return entry.url;
  const allowed = (endpoint.access && endpoint.access.allowedRoles) || [];
  if (allowed.includes(role)) return entry.url;

  const own = String(ids.selfId || "");
  const foreign = String(ids.foreignId || "");
  if (!own || !foreign || own === foreign) return entry.url;

  const pattern = new RegExp(`/${own}(?=/|\\?|$)`);
  return pattern.test(entry.url) ? entry.url.replace(pattern, `/${foreign}`) : entry.url;
}

async function ownershipIds(customerId) {
  const result = await withPg(
    env,
    (client) =>
      client.query(
        `select w.id as weekly_id, v.id as visit_id
           from weekly_management w
           left join visit_reports v on v.customer_id = w.customer_id
          where w.customer_id = $1
          order by w.week_number, w.id, v.id
          limit 1`,
        [customerId],
      ),
    "role-matrix-plan",
  );
  const row = result.rows[0];
  if (!row) return {};
  // SQL aliases are snake_case; the plan consumes camelCase keys.
  return { weeklyId: row.weekly_id, visitId: row.visit_id ?? null };
}

function negatives(ids) {
  const protectedUrl = "/api/dashboard/summary";
  const list = [
    { case: "neg1", name: "no Authorization header", actor: "anonymous", url: protectedUrl, expect: [401] },
    { case: "neg2", name: "expired token", actor: "expired", url: protectedUrl, expect: [401] },
    { case: "neg2", name: "wrong-secret token", actor: "wrongSecret", url: protectedUrl, expect: [401] },
    { case: "neg2", name: "malformed token", actor: "garbage", url: protectedUrl, expect: [401] },
    { case: "neg2", name: "token for unknown user", actor: "unknownUser", url: protectedUrl, expect: [401] },
    { case: "neg3", name: "customer without link", actor: "nolink", url: "/api/portal/me", expect: [403] },
    { case: "neg4", name: "inactive account", actor: "inactive", url: protectedUrl, expect: [403] },
    { case: "neg5", name: "pending account", actor: "pending", url: protectedUrl, expect: [403] },
    { case: "neg6", name: "blocked account", actor: "blocked", url: protectedUrl, expect: [403] },
  ];
  if (ids.weeklyId) {
    list.push({
      case: "neg7",
      name: "pairA reading pairB's weekly row",
      actor: "pairA",
      url: `/api/portal/weeks/${ids.weeklyId}`,
      expect: [404],
      crossTenant: true,
    });
  }
  return list;
}

async function main() {
  if (!fs.existsSync(PLAN_FILE)) throw new Error(`missing ${PLAN_FILE} — run build/build-coverage-plan.mjs first`);
  const coveragePlan = readJson(PLAN_FILE);
  if (coveragePlan.runId !== env.runTag) throw new Error(`plan is ${coveragePlan.runId}, expected ${env.runTag}`);

  const matrix = readJson(path.join(ROOT, "docs", "load-tests", "endpoint-matrix.json"));
  const fixtures = readJson(path.join(env.paths.runsDir, env.runTag, "fixtures.json"));
  const ownership = fixtures.ownership || {};
  if (!ownership.pairB) throw new Error("fixtures.ownership.pairB missing — re-run seed-portal.mjs");

  const jwts = readJson(path.join(env.paths.runsDir, env.runTag, "jwts.json"));
  const ids = await ownershipIds(ownership.pairB.customerId);
  const selfId = coveragePlan.fixtures && coveragePlan.fixtures.staffUserId;
  const foreignMember =
    jwts.staff.find((member) => member.key === "ad") || jwts.staff.find((member) => member.id !== selfId);
  const access = accessGrid(coveragePlan, matrix, { selfId, foreignId: foreignMember && foreignMember.id });
  const neg = negatives(ids);

  const plan = {
    schemaVersion: 1,
    runId: env.runTag,
    generatedAt: new Date().toISOString(),
    baseUrl: env.baseUrl,
    counts: { access: access.length, negatives: neg.length },
    access,
    negatives: neg,
  };

  fs.writeFileSync(OUT_FILE, `${JSON.stringify(plan, null, 2)}\n`, "utf8");

  console.log("");
  console.log(`SKB-CRM 2.0.0 — role-matrix plan (${env.runTag})`);
  console.log(`  access    : ${access.length} (${coveragePlan.entries.length} GETs x 6 actors)`);
  console.log(`  negatives : ${neg.length}${ids.weeklyId ? "" : " (neg7 skipped: pairB has no weekly row)"}`);
  console.log(`  written   : ${path.relative(ROOT, OUT_FILE).replace(/\\/g, "/")}`);
  console.log("");
}

main().catch((error) => {
  console.error(`[build-role-matrix-plan] ${error.message}`);
  process.exitCode = 1;
});
