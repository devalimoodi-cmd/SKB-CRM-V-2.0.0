#!/usr/bin/env node
// ============================================================
// setup/make-jwt.mjs  (G3)
// Mint JWT fixtures for every account created by setup/seed-portal.mjs.
// ------------------------------------------------------------
// Tokens are signed locally with the SAME JWT_SECRET the test backend loaded,
// so the suite never spends a login round-trip to get a token — except in
// verify-fixtures.mjs, which deliberately proves the login path works.
//
// Why a hand-signed token is faithful:
//   Backend/middleware/auth.js `protect` does jwt.verify(token).id and then
//   re-reads the user row (status, role, customer_id) from the database on
//   every request. Only `id` has to be correct; payload extras are cosmetic.
//   No `sid` claim ⇒ no user_sessions row is required (auth.js:70-87).
//
// ENFORCE_SINGLE_SESSION must be false on the test backend (it is, by default):
// with `true`, auth.js:92-100 rejects any token that differs from users.token.
//
// Usage:
//   node tools/load-tests/setup/make-jwt.mjs            # mint
//   node tools/load-tests/setup/make-jwt.mjs --check    # validate existing file
//   node tools/load-tests/setup/make-jwt.mjs --ttl=8h   # non-default lifetime
//
// Output (mode 0600 — tokens are bearer credentials):
//   tools/load-tests/.run/<runTag>/jwts.json
//   tools/load-tests/fixtures/jwts.json            (0600, k6 pointer; tools/ is git-ignored)
//   docs/load-tests/reports/<runTag>/jwts.meta.json  (usernames + counts only, tokens stripped)
// ============================================================
"use strict";


import fs from "node:fs";
import path from "node:path";
import {
  BACKEND_DIR,
  LOADTEST_DIR,
  artifactDir,
  loadEnv,
  parseEnvFile,
  requireFromBackend,
  runDir,
} from "../lib/env.mjs";
import { assertSafeTarget, tagged } from "../lib/guards.mjs";
import { withPg } from "../lib/pg.mjs";

const jwt = requireFromBackend("jsonwebtoken");

const CHECK_ONLY = process.argv.includes("--check");
const TTL = (process.argv.find((arg) => arg.startsWith("--ttl=")) || "--ttl=6h").slice("--ttl=".length);

const env = loadEnv();
assertSafeTarget(env);

function jwtSecret() {
  const secret = process.env.JWT_SECRET || parseEnvFile(path.join(BACKEND_DIR, ".env")).JWT_SECRET;
  if (!secret) throw new Error("JWT_SECRET missing from Backend/.env (the test backend signs with it)");
  return secret;
}

const secret = jwtSecret();

// `id` is the only claim auth.js trusts; the rest mirrors what login emits so
// requests look realistic in backend logs.
function tokenFor(row, expiresIn = TTL) {
  return jwt.sign(
    { id: row.id, username: row.username, email: row.email, role: row.role },
    secret,
    { expiresIn, algorithm: "HS256" },
  );
}

function writeSecure(file, payload) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, { encoding: "utf8", mode: 0o600 });
  try {
    fs.chmodSync(file, 0o600); // the mode above is ignored when the file already exists
  } catch {
    /* Windows / some mounts: best effort only */
  }
}

// docs/load-tests/reports/<runTag>/ is a tracked artifact directory, so the
// copy stored there never contains a bearer token — usernames are enough to
// reproduce a run, and the real tokens stay in the git-ignored .run folder.
function redact(fixture) {
  const strip = (rows = []) => rows.map(({ token, ...rest }) => rest);
  return {
    runId: fixture.runId,
    generatedAt: fixture.generatedAt,
    ttl: fixture.ttl,
    redacted: true,
    note: "bearer tokens live in tools/load-tests/.run/<runTag>/jwts.json (0600, git-ignored)",
    counts: fixture.counts,
    staff: strip(fixture.staff),
    negatives: strip(fixture.negatives),
    ownership: strip(fixture.ownership),
    portal: strip(fixture.portal),
    invalid: Object.fromEntries(Object.keys(fixture.invalid || {}).map((key) => [key, "<redacted>"])),
  };
}

function writeJson(file, payload) {
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, `${JSON.stringify(payload, null, 2)}\n`, "utf8");
}

async function loadRows() {
  const prefix = tagged(env, "");
  return withPg(
    env,
    async (client) => {
      const { rows } = await client.query(
        `select id, username, email, role, status, customer_id
           from users
          where left(username, length($1)) = $1
          order by id`,
        [prefix],
      );
      return rows;
    },
    "make-jwt",
  );
}

// ✅ نشست ساختگی برای کیس «بستن یک نشست»: کاربر جدید لازم نیست، چون
//    توکن‌های سوئیت claim `sid` ندارند و بستن نشست‌های یک کاربر به آن‌ها
//    کاری ندارد (auth.js فقط وقتی sid وجود دارد نشست را می‌سنجد).
async function ensureProbeSession(env, rows) {
  const sample = rows.find((row) => row.role === "expert") || rows[0];
  if (!sample) return null;
  const sid = `${tagged(env, "probe_session")}`.slice(0, 60);
  return withPg(
    env,
    async (client) => {
      await client.query(
        `insert into user_sessions
           (user_id, username, role, sid, ip, user_agent,
            started_at, last_activity_at, created_at, updated_at)
         values ($1, $2, $3, $4, '127.0.0.1', 'load-test probe',
                 now(), now(), now(), now())
         on conflict (sid) do update
           set ended_at = null, end_reason = null, last_activity_at = now()`,
        [sample.id, sample.username, sample.role, sid],
      );
      return sid;
    },
    "make-jwt probe-session",
  );
}
function buildFixture(rows) {
  const byUsername = new Map(rows.map((row) => [row.username, row]));
  const pick = (suffix) => byUsername.get(tagged(env, suffix)) || null;

  const staffKeys = ["sa", "ad", "sub", "ex1", "ex2", "ro"];
  const negativeKeys = ["nolink", "inactive", "pending", "blocked"];

  const staff = staffKeys
    .map((key) => {
      const row = pick(key);
      if (!row) return null;
      return { key, id: row.id, username: row.username, role: row.role, token: tokenFor(row) };
    })
    .filter(Boolean);

  const negatives = negativeKeys
    .map((key) => {
      const row = pick(key);
      if (!row) return null;
      return {
        key,
        id: row.id,
        username: row.username,
        role: row.role,
        status: row.status,
        // Valid signature on purpose: the negative tests must prove the API
        // rejects by *status*, not because the token failed to verify.
        token: tokenFor(row),
      };
    })
    .filter(Boolean);

  const portal = rows
    .filter(
      (row) =>
        row.role === "customer" &&
        row.status === "active" &&
        row.customer_id &&
        row.username.startsWith(`${tagged(env, "")}c`),
    )
    .map((row) => ({
      id: row.id,
      customerId: row.customer_id,
      username: row.username,
      token: tokenFor(row),
    }));

  // pa/pb are customers too, but they exist for cross-customer ownership tests
  // (expect 404/403), not to be part of the portal traffic pool.
  const ownership = ["pa", "pb"]
    .map((suffix) => {
      const row = pick(suffix);
      if (!row) return null;
      return {
        key: suffix === "pa" ? "pairA" : "pairB",
        id: row.id,
        customerId: row.customer_id,
        username: row.username,
        token: tokenFor(row),
      };
    })
    .filter(Boolean);

  if (staff.length !== staffKeys.length || negatives.length !== negativeKeys.length) {
    throw new Error(
      `fixtures incomplete — staff ${staff.length}/${staffKeys.length}, negatives ${negatives.length}/${negativeKeys.length}. Run seed-portal.mjs first.`,
    );
  }
  if (!portal.length) throw new Error("no active portal users found — run seed-portal.mjs first");

  // Invalid-token material for the role-matrix negative cases.
  const saId = pick("sa").id;
  const invalid = {
    expired: jwt.sign({ id: saId }, secret, { expiresIn: "-1h" }),
    wrongSecret: jwt.sign({ id: saId }, `${secret}-not-the-backend-secret`, { expiresIn: "1h" }),
    garbage: "not.a.jwt",
    unknownUser: jwt.sign({ id: 999999999 }, secret, { expiresIn: "1h" }),
  };

  return {
    schemaVersion: 2,
    runId: env.runTag,
    generatedAt: new Date().toISOString(),
    database: env.db.name,
    baseUrl: env.baseUrl,
    ttl: TTL,
    staff,
    negatives,
    ownership,
    portal,
    invalid,
    counts: {
      staff: staff.length,
      negatives: negatives.length,
      ownership: ownership.length,
      portal: portal.length,
    },
  };
}

function validate(fixture) {
  const problems = [];
  for (const member of [...fixture.staff, ...fixture.negatives, ...(fixture.ownership || []), ...fixture.portal]) {
    try {
      const decoded = jwt.verify(member.token, secret);
      if (decoded.id !== member.id) problems.push(`${member.username}: id ${decoded.id} != ${member.id}`);
    } catch (error) {
      problems.push(`${member.username}: ${error.message}`);
    }
  }
  // These must fail *verification*.
  for (const name of ["expired", "wrongSecret", "garbage"]) {
    const token = fixture.invalid?.[name];
    if (!token) continue;
    try {
      jwt.verify(token, secret);
      problems.push(`invalid.${name} unexpectedly verifies`);
    } catch {
      /* expected */
    }
  }
  // This one must verify (correct secret, absent user id) so that the 401 it
  // produces in the role matrix is attributable to the DB lookup.
  if (fixture.invalid?.unknownUser) {
    try {
      jwt.verify(fixture.invalid.unknownUser, secret);
    } catch (error) {
      problems.push(`invalid.unknownUser must carry a valid signature: ${error.message}`);
    }
  }
  return problems;
}

function recordJwtManifest(file, payload) {
  if (!fs.existsSync(file)) return;
  const manifest = JSON.parse(fs.readFileSync(file, "utf8"));
  manifest.artifacts = { ...(manifest.artifacts || {}), jwtsMeta: "jwts.meta.json" };
  manifest.jwt = payload;
  manifest.steps = {
    ...(manifest.steps || {}),
    makeJwt: { ok: true, generatedAt: payload.generatedAt, ttl: payload.ttl, counts: payload.counts },
  };
  fs.writeFileSync(file, `${JSON.stringify(manifest, null, 2)}\n`, "utf8");
}

async function main() {
  const runFile = path.join(runDir(env), "jwts.json");
  const artifactFile = path.join(artifactDir(env), "jwts.meta.json");

  if (CHECK_ONLY) {
    if (!fs.existsSync(runFile)) throw new Error(`no tokens at ${runFile} — run make-jwt.mjs first`);
    const fixture = JSON.parse(fs.readFileSync(runFile, "utf8"));
    if (fixture.runId !== env.runTag) throw new Error(`tokens belong to ${fixture.runId}, not ${env.runTag}`);
    const problems = validate(fixture);
    console.log(`[make-jwt] check ${problems.length ? "FAILED" : "OK"} — ${problems.length} problem(s)`);
    for (const problem of problems) console.log(`  - ${problem}`);
    if (problems.length) process.exitCode = 1;
    return;
  }

  const rows = await loadRows();
  // ✅ ردیف نشست ساختگی پیش از ساخت fixture (برای کیس revoke)
  await ensureProbeSession(env, rows);
  const fixture = buildFixture(rows);

  // Portal pool size must match what seed-portal wrote, or the coverage sweep
  // and the capacity profiles would silently test a smaller dataset.
  const fixturesPath = path.join(runDir(env), "fixtures.json");
  const expectedPortal = fs.existsSync(fixturesPath)
    ? JSON.parse(fs.readFileSync(fixturesPath, "utf8")).portalUsers.length
    : env.seed.portalUsers;
  if (fixture.counts.portal !== expectedPortal) {
    throw new Error(`portal token count ${fixture.counts.portal} != fixtures ${expectedPortal}`);
  }

  const problems = validate(fixture);
  if (problems.length) throw new Error(`self-check failed:\n - ${problems.join("\n - ")}`);

  writeSecure(runFile, fixture);
  writeJson(artifactFile, redact(fixture));
  // k6 scripts open fixtures/jwts.json (a fixed relative path); it always
  // mirrors the newest run and carries runId so a stale copy is detectable.
  writeSecure(path.join(LOADTEST_DIR, "fixtures", "jwts.json"), fixture);

  const manifestPath = path.join(artifactDir(env), "manifest.json");
  recordJwtManifest(manifestPath, {
    generatedAt: fixture.generatedAt,
    ttl: TTL,
    counts: fixture.counts,
    path: path.relative(env.paths.root, runFile).replace(/\\/g, "/"),
  });

  console.log("");
  console.log(`SKB-CRM 2.0.0 — JWT fixtures (${env.runTag})`);
  console.log(`  database : ${env.db.name}@${env.db.host}:${env.db.port}`);
  console.log(`  ttl      : ${TTL}`);
  console.log(`  staff    : ${fixture.counts.staff}  (${fixture.staff.map((s) => s.key).join(", ")})`);
  console.log(`  negatives: ${fixture.counts.negatives}  (${fixture.negatives.map((s) => s.key).join(", ")})`);
  console.log(`  ownership: ${fixture.counts.ownership}  (${fixture.ownership.map((s) => s.key).join(", ")})`);
  console.log(`  portal   : ${fixture.counts.portal}`);
  console.log(`  invalid  : ${Object.keys(fixture.invalid).join(", ")}`);
  console.log(`  written  : ${path.relative(env.paths.root, runFile).replace(/\\/g, "/")} (0600)`);
  console.log(`             ${path.relative(env.paths.root, artifactFile).replace(/\\/g, "/")} (redacted, no tokens)`);
  console.log(`             ${path.relative(env.paths.root, path.join(LOADTEST_DIR, "fixtures", "jwts.json")).replace(/\\/g, "/")} (0600, k6 pointer)`);
  console.log("");
}

main().catch((error) => {
  console.error(`[make-jwt] ${error.message}`);
  process.exitCode = 1;
});
