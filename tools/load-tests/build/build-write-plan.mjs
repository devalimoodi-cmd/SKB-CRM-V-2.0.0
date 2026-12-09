#!/usr/bin/env node
// ============================================================
// build/build-write-plan.mjs  (G5 — write classes)
// Compiles config/write-specs.mjs + endpoint-matrix.json into the executable
// plan for k6/coverage/03-write-classes.js.
// ------------------------------------------------------------
// Contract (plan §6.3):
//   * every write endpoint in the matrix gets exactly one disposition —
//     executed · delegated (04-uploads) · pending (pass 2);
//   * a spec that the matrix does not contain is a hard error (typo guard);
//   * every `uses` reference must be produced by an earlier case;
//   * denied (class D) cases always carry an actor the matrix predicts will be
//     refused, and a missing id, so a broken guard cannot mutate anything.
//
// Usage: node tools/load-tests/build/build-write-plan.mjs
// Output: tools/load-tests/fixtures/write-plan.json
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { LOADTEST_DIR, ROOT, loadEnv } from "../lib/env.mjs";
import { assertSafeTarget } from "../lib/guards.mjs";
import {
  ACTOR_ORDER,
  DELEGATED,
  DICTIONARY_TYPES,
  MISSING_ID,
  MISSING_ROLE,
  PENDING_MODULES,
  SPECS,
  dictionaryBody,
  tagFor,
} from "../config/write-specs.mjs";

const env = loadEnv();
assertSafeTarget(env);

const COVERAGE_PLAN = path.join(LOADTEST_DIR, "fixtures", "coverage-plan.json");
const OUT_FILE = path.join(LOADTEST_DIR, "fixtures", "write-plan.json");
const MATRIX_FILE = path.join(ROOT, "docs", "load-tests", "endpoint-matrix.json");

const ACTOR_ROLE = {
  sa: "super_admin",
  ad: "admin",
  sub: "sub_admin",
  ex1: "expert",
  ex2: "expert",
  ro: "read_only",
  c0001: "customer",
  anonymous: "anonymous",
};

const readJson = (file) => JSON.parse(fs.readFileSync(file, "utf8"));

function availableActors(jwts) {
  const set = new Set(["anonymous"]);
  for (const member of jwts.staff || []) set.add(member.key);
  for (const member of jwts.negatives || []) set.add(member.key);
  for (const member of jwts.ownership || []) set.add(member.key);
  if ((jwts.portal || []).length) set.add("c0001");
  return set;
}

// Matrix expectation for one role: 401/403/404 numbers or the string "2xx".
function expectedFor(endpoint, actor) {
  const role = ACTOR_ROLE[actor];
  const wanted = endpoint.access && endpoint.access.expect ? endpoint.access.expect[role] : "2xx";
  return { role, wanted };
}

function pickActor(endpoint, available) {
  const order = endpoint.writeClass === "D" ? ACTOR_ORDER.deny : ACTOR_ORDER.allow;
  for (const actor of order) {
    const { role, wanted } = expectedFor(endpoint, actor);
    if (!available.has(actor)) continue;
    if (endpoint.writeClass === "D") {
      if (Number(wanted) === 401 || Number(wanted) === 403) return { actor, role, expected: Number(wanted) };
    } else if (wanted === "2xx") {
      return { actor, role, expected: null };
    }
  }
  return null;
}

// Any :param → an explicit pathParams value, the first produced ref, or an id
// that cannot exist (denied routes). `:role` keeps its fixed missing role so a
// class-D case can never touch a real role.
function buildUrl(endpoint, uses, spec = {}) {
  const params = spec.pathParams || {};
  return endpoint.fullPath.replace(/:([A-Za-z][A-Za-z0-9_]*)/g, (match, name) => {
    if (name === "role") return MISSING_ROLE;
    if (Object.prototype.hasOwnProperty.call(params, name)) return String(params[name]);
    return uses.length ? `{{${uses[0]}}}` : String(MISSING_ID);
  });
}

function bodyFor(endpoint, spec, tag) {
  if (typeof spec.body === "function") return spec.body(tag);
  if (spec.family !== "dictionary") return null;
  const slug = endpoint.path.split("/")[1];
  const kind = endpoint.method === "POST" ? "create" : endpoint.method === "PUT" ? "update" : "delete";
  return dictionaryBody(slug, kind, tag);
}

function buildCases(matrixWrites, tag, available) {
  const cases = [];
  const produced = new Map();
  const byId = new Map(matrixWrites.map((endpoint) => [endpoint.id, endpoint]));

  for (const [id, spec] of Object.entries(SPECS)) {
    const endpoint = byId.get(id);
    if (!endpoint) throw new Error(`spec "${id}" is not a write endpoint in endpoint-matrix.json`);
    const uses = spec.uses || [];
    for (const ref of uses) {
      if (!produced.has(ref)) throw new Error(`spec "${id}" uses ${ref} before any case produces it`);
    }
    const chosen = spec.actor
      ? { actor: spec.actor, role: ACTOR_ROLE[spec.actor], expected: spec.expect[0] }
      : pickActor(endpoint, available);
    if (!chosen) throw new Error(`no actor for "${id}" (class ${endpoint.writeClass})`);
    if (!available.has(chosen.actor)) throw new Error(`actor ${chosen.actor} missing from jwts.json — re-run make-jwt.mjs`);
    if (!spec.actor && endpoint.writeClass !== "D" && !uses.length) {
      if (expectedFor(endpoint, chosen.actor).wanted !== "2xx") {
        throw new Error(`actor ${chosen.actor} is not allowed for "${id}"`);
      }
    }

    const url = buildUrl(endpoint, uses, spec);
    cases.push({
      id,
      family: spec.family,
      class: endpoint.writeClass,
      actor: chosen.actor,
      role: chosen.role,
      method: endpoint.method,
      url,
      body: bodyFor(endpoint, spec, tag),
      expect: spec.expect,
      uses,
      capture: spec.capture || null,
      note: spec.basis || null,
      restoreStrategy: spec.restoreStrategy || null,
      // Conditional mounts (matrix `conditional:true`) can legitimately answer
      // 404 when the controller function is absent; the case is then recorded
      // as `absent`, never as a pass or a silent skip.
      allowAbsent: Boolean(endpoint.conditional),
    });
    if (spec.capture) produced.set(spec.capture.as, id);
  }
  return cases;
}

function ledger(matrixWrites) {
  const matrixIds = new Set(matrixWrites.map((endpoint) => endpoint.id));
  for (const id of Object.keys(SPECS)) {
    if (!matrixIds.has(id)) throw new Error(`spec "${id}" is not a write endpoint in endpoint-matrix.json`);
  }
  const delegated = [];
  for (const [id, to] of Object.entries(DELEGATED)) {
    const endpoint = matrixWrites.find((item) => item.id === id);
    if (!endpoint) throw new Error(`delegated "${id}" is not a write endpoint in the matrix`);
    const guarded = (endpoint.guards.uploads || []).length > 0 || endpoint.guards.portalEndpoint;
    if (!guarded) throw new Error(`"${id}" is delegated to ${to} but the matrix shows no upload guard`);
    delegated.push({ id, module: endpoint.module, to });
  }

  const delegatedIds = new Set(delegated.map((item) => item.id));
  const pending = [];
  for (const endpoint of matrixWrites) {
    if (Object.prototype.hasOwnProperty.call(SPECS, endpoint.id)) continue;
    if (delegatedIds.has(endpoint.id)) continue;
    const reason = PENDING_MODULES[endpoint.module];
    if (!reason) {
      throw new Error(
        `no disposition for "${endpoint.id}" (${endpoint.module}) — add a spec, a DELEGATED entry, or a PENDING_MODULES reason`,
      );
    }
    pending.push({ id: endpoint.id, module: endpoint.module, class: endpoint.writeClass, reason });
  }

  const counts = {
    writes: matrixWrites.length,
    executed: Object.keys(SPECS).length,
    denied: matrixWrites.filter((endpoint) => endpoint.writeClass === "D" && Object.prototype.hasOwnProperty.call(SPECS, endpoint.id)).length,
    delegated: delegated.length,
    pending: pending.length,
    skipped: 0,
  };
  if (counts.executed + counts.delegated + counts.pending !== counts.writes) {
    throw new Error(`ledger does not balance: ${JSON.stringify(counts)}`);
  }
  return { counts, delegated, pending };
}

function byClass(cases) {
  const out = {};
  for (const item of cases) out[item.class] = (out[item.class] || 0) + 1;
  return out;
}

function main() {
  if (!fs.existsSync(COVERAGE_PLAN)) throw new Error("missing fixtures/coverage-plan.json — run build/build-coverage-plan.mjs first");
  const coveragePlan = readJson(COVERAGE_PLAN);
  if (coveragePlan.runId !== env.runTag) throw new Error(`coverage plan is ${coveragePlan.runId}, expected ${env.runTag}`);

  const matrix = readJson(MATRIX_FILE);
  const matrixWrites = matrix.endpoints.filter((endpoint) => endpoint.kind === "write");
  const jwts = readJson(path.join(env.paths.runsDir, env.runTag, "jwts.json"));
  if (jwts.runId !== env.runTag) throw new Error(`jwts are ${jwts.runId}, expected ${env.runTag} — re-run make-jwt.mjs`);

  const available = availableActors(jwts);
  const { counts, delegated, pending } = ledger(matrixWrites);
  const tag = tagFor(env.runTag);
  const cases = buildCases(matrixWrites, tag, available);

  if (cases.length !== counts.executed) {
    throw new Error(`built ${cases.length} cases but the ledger declares ${counts.executed}`);
  }

  const plan = {
    schemaVersion: 1,
    runId: env.runTag,
    generatedAt: new Date().toISOString(),
    baseUrl: env.baseUrl,
    tag,
    fixtures: coveragePlan.fixtures || {},
    phases: [{ phase: "cases", cases }],
    counts: { ...counts, cases: cases.length, byClass: byClass(cases) },
    delegated,
    pending,
    skipped: [],
    rules: {
      dictionaryTypes: DICTIONARY_TYPES.length,
      missingId: MISSING_ID,
      actors: ACTOR_ORDER,
    },
  };

  fs.mkdirSync(path.dirname(OUT_FILE), { recursive: true });
  fs.writeFileSync(OUT_FILE, `${JSON.stringify(plan, null, 2)}\n`, "utf8");

  const pendingByModule = {};
  for (const item of pending) pendingByModule[item.module] = (pendingByModule[item.module] || 0) + 1;

  console.log("");
  console.log(`SKB-CRM 2.0.0 — write plan (${env.runTag})`);
  console.log(`  writes     : ${counts.writes}`);
  console.log(`  executed   : ${counts.executed}  (denied ${counts.denied})`);
  console.log(`  delegated  : ${counts.delegated}  → 04-uploads.js`);
  console.log(`  pending    : ${counts.pending}  (${Object.keys(pendingByModule).length} modules, pass 2)`);
  console.log(`  cases      : ${cases.length}  ${JSON.stringify(byClass(cases))}`);
  console.log(`  tag        : ${tag}`);
  console.log(`  written    : ${path.relative(ROOT, OUT_FILE).replace(/\\/g, "/")}`);
  console.log("");
}

try {
  main();
} catch (error) {
  console.error(`[build-write-plan] ${error.message}`);
  process.exitCode = 1;
}

