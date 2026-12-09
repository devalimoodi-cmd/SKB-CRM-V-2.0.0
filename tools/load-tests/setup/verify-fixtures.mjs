#!/usr/bin/env node
// ============================================================
// setup/verify-fixtures.mjs
// Gate 2b — proves the fixtures exist AND that the API on :5100 reads them.
// ------------------------------------------------------------
// DB counts alone cannot prove the backend is wired to SKB-CRM-loadtest; a real
// login over HTTP can, because it returns a token only for a row the API can see.
//
// Usage: node tools/load-tests/setup/verify-fixtures.mjs [--json]
// Exit:  0 = every check passed
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { loadEnv, runDir, artifactDir } from "../lib/env.mjs";
import { assertSafeTarget, tagged } from "../lib/guards.mjs";
import { withPg } from "../lib/pg.mjs";
import { readManifest, updateManifest } from "../lib/manifest.mjs";

const JSON_ONLY = process.argv.includes("--json");
const env = loadEnv();

const checks = [];
function check(name, ok, detail) {
  checks.push({ name, ok: Boolean(ok), detail });
  if (!JSON_ONLY) console.log(`  [${ok ? "OK  " : "FAIL"}] ${name} — ${detail}`);
  return Boolean(ok);
}

function readCurrentRun() {
  const file = path.join(env.paths.runsDir, "current.json");
  if (!fs.existsSync(file)) throw new Error("no preflight run found — run setup/preflight.mjs first");
  const current = JSON.parse(fs.readFileSync(file, "utf8"));
  if (current.runId !== env.runTag) {
    throw new Error(`run tag mismatch: verify "${env.runTag}" vs preflight "${current.runId}"`);
  }
  return current;
}

async function login(username, password) {
  const started = Date.now();
  const response = await fetch(`${env.baseUrl}/api/users/login`, {
    method: "POST",
    headers: { "content-type": "application/json", "x-loadtest": "verify-fixtures" },
    body: JSON.stringify({ username, password }),
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  const token = body?.data?.token || body?.token || null;
  return { status: response.status, token, body, ms: Date.now() - started };
}

async function get(pathname, token) {
  const response = await fetch(`${env.baseUrl}${pathname}`, {
    headers: token ? { authorization: `Bearer ${token}` } : {},
    signal: AbortSignal.timeout(15000),
  });
  const body = await response.json().catch(() => ({}));
  return { status: response.status, body };
}

async function dbChecks(fixtures, expectedBulk) {
  const prefix = tagged(env, "");
  const portalPrefix = tagged(env, "c");
  const docPrefix = tagged(env, "doc");
  const visitPrefix = tagged(env, "visit");
  const expected = {
    portalUsers: fixtures.portalUsers.length,
    weeks: fixtures.portalUsers.length * 30,
    visits: fixtures.portalUsers.length * 3,
    documents: fixtures.portalUsers.length * 2,
  };

  const counts = await withPg(
    env,
    async (client) => {
      const one = async (sql, params = []) => {
        const { rows } = await client.query(sql, params);
        return Number(rows[0].n);
      };
      return {
        staff: await one("select count(*)::int as n from users where left(username, length($1)) = $1", [prefix]),
        portalLinked: await one(
          `select count(*)::int as n
             from users u
             join customer_personal_information c on c.id = u.customer_id
            where left(u.username, length($1)) = $1
              and u.role = 'customer' and u.status = 'active' and c.status = 'active'`,
          [portalPrefix],
        ),
        distinctLinks: await one(
          `select count(distinct u.customer_id)::int as n
             from users u
            where left(u.username, length($1)) = $1 and u.role = 'customer'`,
          [portalPrefix],
        ),
        weeks: await one(
          `select count(*)::int as n
             from weekly_management m
             join customer_personal_information c on c.id = m.customer_id
            where left(c.email, length($1)) = $1`,
          [portalPrefix],
        ),
        visits: await one("select count(*)::int as n from visit_reports where left(report_text, length($1)) = $1", [
          visitPrefix,
        ]),
        documents: await one("select count(*)::int as n from portal_documents where left(title, length($1)) = $1", [
          docPrefix,
        ]),
        orphanCustomers: await one(
          `select count(*)::int as n
             from users u
            where left(u.username, length($1)) = $1
              and u.role = 'customer' and u.customer_id is null and u.username <> $2`,
          [prefix, tagged(env, "nolink")],
        ),
        statuses: await one(
          `select count(*)::int as n from users
            where left(username, length($1)) = $1 and status in ('inactive', 'pending', 'blocked')`,
          [prefix],
        ),
        // Bulk dataset (seed-bulk.mjs) is not run-tag scoped: it is shared by
        // every run and lives at the deterministic id range 1000001..1000000+N.
        bulkCustomers: await one(
          "select count(*)::int as n from customer_personal_information where email like 'bulk+%@example.test'",
        ),
        bulkWeekly: await one(
          `select count(*)::int as n
             from weekly_management m
             join customer_personal_information c on c.id = m.customer_id
            where c.email like 'bulk+%@example.test'`,
        ),
      };
    },
    "verify-fixtures",
  );

  const expectedTotal = fixtures.staff.length + fixtures.negatives.length + 2 + expected.portalUsers;
  check("total fixtures", counts.staff === expectedTotal, `${counts.staff}/${expectedTotal} lt* accounts`);
  check(
    "portal users linked & active",
    counts.portalLinked === expected.portalUsers,
    `${counts.portalLinked}/${expected.portalUsers}`,
  );
  check(
    "customer links are 1:1",
    counts.distinctLinks === expected.portalUsers,
    `${counts.distinctLinks}/${expected.portalUsers} distinct customer_id`,
  );
  check("weekly history", counts.weeks === expected.weeks, `${counts.weeks}/${expected.weeks}`);
  check("visit reports", counts.visits === expected.visits, `${counts.visits}/${expected.visits}`);
  check("portal documents", counts.documents === expected.documents, `${counts.documents}/${expected.documents}`);
  check("non-active fixtures", counts.statuses === 3, `${counts.statuses}/3 (inactive, pending, blocked)`);
  check("no unexpected unlinked customers", counts.orphanCustomers === 0, `${counts.orphanCustomers} orphan(s)`);

  // Bulk rows are shared state, so an absent dataset is a warning rather than a
  // failure — but a partial one means a seed was interrupted and must be redone.
  // The expectation comes from the manifest (`seed-bulk.mjs --count`), so a run
  // that declares 10k can never be verified against a different size.
  check(
    "bulk dataset (seed-bulk.mjs)",
    counts.bulkCustomers === 0 || counts.bulkCustomers >= expectedBulk,
    counts.bulkCustomers === 0
      ? "not seeded — capacity profiles will only see dataset S"
      : `${counts.bulkCustomers}/${expectedBulk} customers · ${counts.bulkWeekly} weekly rows`,
  );
  return counts;
}

async function httpChecks(fixtures) {
  const staff = fixtures.staff.find((member) => member.suffix === "sa");
  const portal = fixtures.portalUsers[0];
  const inactive = fixtures.negatives.find((member) => member.suffix === "inactive");
  const nolink = fixtures.negatives.find((member) => member.suffix === "nolink");

  // A 200 here can only happen if the API reads the database the seed wrote to.
  const staffLogin = await login(staff.username, fixtures.password);
  check(
    "API↔DB binding (staff login)",
    staffLogin.status === 200 && Boolean(staffLogin.token),
    `POST /api/users/login ${staff.username} → ${staffLogin.status} in ${staffLogin.ms}ms`,
  );

  if (staffLogin.token) {
    const summary = await get("/api/dashboard/summary", staffLogin.token);
    check("dashboard summary", summary.status === 200, `GET /api/dashboard/summary → ${summary.status}`);
  } else {
    check("dashboard summary", false, "skipped: no staff token");
  }

  const portalLogin = await login(portal.username, fixtures.password);
  check(
    "portal login",
    portalLogin.status === 200 && Boolean(portalLogin.token),
    `POST /api/users/login ${portal.username} → ${portalLogin.status}`,
  );

  if (portalLogin.token) {
    const me = await get("/api/portal/me", portalLogin.token);
    const payload = me.body?.data ?? me.body ?? {};
    const linkedId = payload.customer_id ?? payload.customerId ?? payload.customer?.id ?? null;
    check(
      "portal /me returns own customer",
      me.status === 200 && (linkedId === null || Number(linkedId) === portal.customerId),
      `→ ${me.status} customer_id=${linkedId ?? "n/a"} (expected ${portal.customerId})`,
    );
    const weeks = await get("/api/portal/weeks", portalLogin.token);
    check("portal weeks readable", weeks.status === 200, `GET /api/portal/weeks → ${weeks.status}`);
    const docs = await get("/api/portal/documents", portalLogin.token);
    check("portal documents readable", docs.status === 200, `GET /api/portal/documents → ${docs.status}`);
  } else {
    check("portal reads", false, "skipped: no portal token");
  }

  const anonymous = await get("/api/portal/me");
  check("anonymous portal denied", anonymous.status === 401, `GET /api/portal/me without token → ${anonymous.status}`);

  const inactiveLogin = await login(inactive.username, fixtures.password);
  check("inactive login denied", inactiveLogin.status === 403, `→ ${inactiveLogin.status} (protect returns 403)`);

  const nolinkLogin = await login(nolink.username, fixtures.password);
  if (nolinkLogin.token) {
    const denied = await get("/api/portal/me", nolinkLogin.token);
    check("unlinked customer denied", denied.status === 403, `GET /api/portal/me → ${denied.status}`);
  } else {
    check("unlinked customer denied", false, `login returned ${nolinkLogin.status} (expected 200 + token)`);
  }

  // Unknown user keeps the lockout counter of real fixtures untouched.
  const badUser = await login(tagged(env, "nobody"), fixtures.password);
  check("unknown user rejected", badUser.status === 401, `→ ${badUser.status}`);
}

// G3 output must be accepted by the API exactly like a login-issued token.
async function tokenChecks() {
  const file = path.join(runDir(env), "jwts.json");
  if (!fs.existsSync(file)) {
    check("minted tokens", false, "jwts.json missing — run setup/make-jwt.mjs");
    return;
  }
  const jwts = JSON.parse(fs.readFileSync(file, "utf8"));
  const staff = jwts.staff.find((member) => member.key === "sa");
  const portal = jwts.portal[0];
  const inactive = jwts.negatives.find((member) => member.key === "inactive");

  const staffRead = await get("/api/dashboard/summary", staff.token);
  check("minted staff token authenticates", staffRead.status === 200, `GET /api/dashboard/summary → ${staffRead.status}`);

  const portalRead = await get("/api/portal/me", portal.token);
  check("minted portal token authenticates", portalRead.status === 200, `GET /api/portal/me → ${portalRead.status}`);

  // 403 (not 401) is the contract: signature is valid, the account is not active.
  const inactiveRead = await get("/api/portal/me", inactive.token);
  check("minted token of inactive user → 403", inactiveRead.status === 403, `→ ${inactiveRead.status}`);

  for (const name of ["expired", "wrongSecret", "garbage", "unknownUser"]) {
    const probe = await get("/api/portal/me", jwts.invalid[name]);
    check(`invalid.${name} → 401`, probe.status === 401, `→ ${probe.status}`);
  }
}

async function main() {
  assertSafeTarget(env);
  readCurrentRun(); // run-tag guard: refuses if .run/current.json disagrees

  if (!JSON_ONLY) {
    console.log("");
    console.log(`SKB-CRM 2.0.0 — verify fixtures (${env.runTag})`);
    console.log(`  database : ${env.db.name}@${env.db.host}:${env.db.port}`);
    console.log(`  backend  : ${env.baseUrl}`);
    console.log("");
  }

  const fixturesPath = path.join(runDir(env), "fixtures.json");
  if (!fs.existsSync(fixturesPath)) throw new Error("fixtures.json missing — run setup/seed-portal.mjs first");
  const fixtures = JSON.parse(fs.readFileSync(fixturesPath, "utf8"));
  if (fixtures.runId !== env.runTag) {
    throw new Error(`fixtures belong to ${fixtures.runId}, not ${env.runTag}`);
  }

  const counts = await dbChecks(
    fixtures,
    readManifest(env)?.bulk?.customers ?? env.seed.bulkCustomers,
  );
  await httpChecks(fixtures);
  await tokenChecks();

  const report = {
    schemaVersion: 1,
    runId: env.runTag,
    checkedAt: new Date().toISOString(),
    database: env.db.name,
    baseUrl: env.baseUrl,
    counts,
    checks,
    ok: checks.every((entry) => entry.ok),
  };

  const artifacts = artifactDir(env);
  fs.mkdirSync(artifacts, { recursive: true });
  fs.writeFileSync(path.join(artifacts, "verify-fixtures.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");
  fs.writeFileSync(path.join(runDir(env), "verify-fixtures.json"), `${JSON.stringify(report, null, 2)}\n`, "utf8");

  updateManifest(env, (manifest) => {
    manifest.status = report.ok ? "verified" : "verify-failed";
    manifest.verifiedAt = report.checkedAt;
    manifest.verifiedCounts = counts;
    manifest.artifacts = { ...(manifest.artifacts || {}), verifyFixtures: "verify-fixtures.json" };
    manifest.steps = {
      ...(manifest.steps || {}),
      verifyFixtures: { ok: report.ok, checkedAt: report.checkedAt, counts },
    };
    return manifest;
  });

  if (JSON_ONLY) {
    console.log(JSON.stringify(report, null, 2));
  } else {
    const failed = checks.filter((entry) => !entry.ok);
    console.log("");
    console.log(`  result : ${report.ok ? "GREEN" : "RED"} (${checks.length - failed.length} passed, ${failed.length} failed)`);
    console.log(`  report : ${path.relative(env.paths.root, path.join(artifacts, "verify-fixtures.json"))}`);
    console.log("");
  }

  if (!report.ok) process.exitCode = 1;
}

main().catch((error) => {
  console.error(`[verify-fixtures] ${error.message}`);
  process.exitCode = 1;
});
