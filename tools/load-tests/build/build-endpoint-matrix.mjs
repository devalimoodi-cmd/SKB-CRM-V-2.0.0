#!/usr/bin/env node
// ============================================================
// build/build-endpoint-matrix.mjs
// Generates docs/load-tests/endpoint-matrix.{json,md} from SOURCE.
// ------------------------------------------------------------
// Why generated (design correction #5): a hand-written matrix drifts
// silently. This script reads:
//   Backend/server.js                  → mount prefixes
//   Backend/routes/*.js                → method / path / middleware chain
//   Backend/config/permissions.js      → per-role permission defaults
//   Backend/config/portalSchema.js     → portal keys/ownership per endpoint
// and exits non-zero when the inventory no longer matches the locked
// counts, so a newly added route can never be forgotten by the suites.
//
// Usage:
//   node tools/load-tests/build/build-endpoint-matrix.mjs
//   node tools/load-tests/build/build-endpoint-matrix.mjs --check
//      --check : do not write files, only verify counts (CI friendly)
// ============================================================
"use strict";

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";
import { execFileSync } from "node:child_process";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "..", "..", "..");
const backendDir = path.join(root, "Backend");
const routesDir = path.join(backendDir, "routes");
const outDir = path.join(root, "docs", "load-tests");

const requireFromBackend = createRequire(path.join(backendDir, "package.json"));
const permissions = requireFromBackend("./config/permissions.js");
const portalSchema = requireFromBackend("./config/portalSchema.js");

const ROLES = permissions.ROLES;
const PERMISSIONS = permissions.PERMISSIONS;

const argv = process.argv.slice(2);
const CHECK_ONLY = argv.includes("--check");

// Role groups exported by middleware/auth.js. Parsed instead of required so
// the generator never touches sequelize / models / db config.
const ROLE_GROUPS = (() => {
  const groups = {};
  const authSrc = fs.readFileSync(path.join(backendDir, "middleware", "auth.js"), "utf8");
  for (const match of authSrc.matchAll(/const\s+([A-Z][A-Z0-9_]*_ROLES)\s*=\s*\[([^\]]*)\]/g)) {
    groups[match[1]] = [...match[2].matchAll(/["']([a-z_]+)["']/g)].map((m) => m[1]);
  }
  return groups;
})();


// ------------------------------------------------------------
// Locked inventory (verified against source before implementation).
// A mismatch means routes changed → update expectations deliberately.
// ------------------------------------------------------------
const EXPECTED = {
  modules: 34,
  handlers: 321,
  gets: 147,
  writes: 174,
  writesByClass: { A: 79, B: 58, C: 19, D: 18 },
  getsExecuted: 138,
  getsSkipped: 9,
};

// ------------------------------------------------------------
// Skip register for GET endpoints (decision D4: SMS = skip).
// Every skip MUST carry a closed-enum reason; unexplained skips fail
// the build (invariant: unexplainedSkips === 0).
// ------------------------------------------------------------
const SKIP_GETS = [
  { path: "/api/sms/credit", reason: "external_sms_provider", note: "sms.ir /credit" },
  { path: "/api/sms/lines", reason: "external_sms_provider", note: "sms.ir /line" },
  { path: "/api/sms/status/:messageId", reason: "external_sms_provider", note: "sms.ir /send/:id" },
  { path: "/api/sms/received", reason: "external_sms_provider", note: "sms.ir /receive/latest" },
  { path: "/api/sms/check-status/:messageId", reason: "external_sms_provider", note: "sms.ir lookup" },
  { path: "/api/sms/update-status/:messageId", reason: "state_changing_get", note: "GET mutates sms_logs + calls provider" },
  { path: "/api/sms/update-status/flock/:customerId/:flockId", reason: "state_changing_get", note: "GET mutates delivery state" },
  { path: "/api/sms/update-status/customer/:customerId", reason: "state_changing_get", note: "GET mutates delivery state" },
  { path: "/api/weather/customer/:customerId", reason: "external_weather_api", note: "api.open-meteo.com (8s timeout, 20m cache)" },
];

// ------------------------------------------------------------
// Write classification (design corrections #1 / #5).
//   A = safe & run-scoped (create → read → update → delete own rows)
//   B = global state → snapshot + one run-scoped row + restore
//   C = identity / OTP / queue / multipart → once, with probe fixtures
//   D = external, destructive-identity or ACL → assert denial only
// Rules are matched D → B → C, default A.
// ------------------------------------------------------------
const WRITE_RULES = [
  { cls: "D", file: "smsRoutes.js", reason: "external_sms_provider" },
  { cls: "D", file: "dashboardRoutes.js", path: "/send-bulk-sms", reason: "external_sms_provider" },
  { cls: "D", file: "permissionRoutes.js", reason: "global_acl_state" },
  { cls: "D", file: "userRoutes.js", path: "/setup-admin", reason: "one_time_bootstrap" },
  { cls: "D", file: "userRoutes.js", method: "DELETE", path: "/:id", reason: "identity_destructive" },
  { cls: "D", file: "customerRegistrationRoutes.js", method: "DELETE", path: "/:id", reason: "identity_destructive" },

  { cls: "B", file: "dictionaryRoutes.js", reason: "global_reference_data" },
  { cls: "B", file: "settingsRoutes.js", reason: "global_settings" },
  { cls: "B", file: "siteContentRoutes.js", reason: "global_branding" },

  { cls: "C", file: "registrationRoutes.js", reason: "registration_queue" },
  { cls: "C", file: "portalRoutes.js", path: "/documents", reason: "upload_multipart" },
  { cls: "C", file: "portalRoutes.js", path: "/profile/mobile/request", reason: "otp_flow" },
  { cls: "C", file: "portalRoutes.js", path: "/profile/mobile/confirm", reason: "otp_flow" },
  { cls: "C", file: "userRoutes.js", method: "POST", path: "/login", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "POST", path: "/login/verify", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "POST", path: "/login/resend", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "POST", path: "/login/cancel", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "POST", path: "/register", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "POST", path: "/logout", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "POST", path: "/:id/reset-token", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "POST", path: "/:id/unlock", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "PUT", path: "/:id/change-password", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "PUT", path: "/:id/preferences", reason: "identity_flow" },
  { cls: "C", file: "userRoutes.js", method: "PUT", path: "/:id/online-status", reason: "presence_state" },
  { cls: "C", file: "userRoutes.js", method: "PATCH", path: "/:id/online-status", reason: "presence_state" },
];

function ruleMatches(rule, entry) {
  if (rule.file !== entry.file) return false;
  if (rule.method && rule.method !== entry.method) return false;
  if (rule.path && rule.path !== entry.path) return false;
  return true;
}

function classifyWrite(entry) {
  for (const rule of WRITE_RULES) {
    if (ruleMatches(rule, entry)) return { cls: rule.cls, reason: rule.reason };
  }
  return { cls: "A", reason: "run_scoped_crud" };
}


// ============================================================
// Small source scanners (no AST dependency on purpose: the routers use
// a narrow, stable style and this keeps the tool dependency-free).
// ============================================================
const read = (file) => fs.readFileSync(file, "utf8");

// Returns the text between the "(" at openIdx and its matching ")".
function parseBalanced(src, openIdx) {
  let depth = 0;
  let inStr = null;
  for (let i = openIdx; i < src.length; i += 1) {
    const ch = src[i];
    if (inStr) {
      if (ch === "\\") { i += 1; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { inStr = ch; continue; }
    if (ch === "(") depth += 1;
    else if (ch === ")") {
      depth -= 1;
      if (depth === 0) return { argsText: src.slice(openIdx + 1, i), endIdx: i };
    }
  }
  throw new Error("unbalanced parentheses");
}

function splitTopLevelArgs(text) {
  const parts = [];
  let depth = 0;
  let start = 0;
  let inStr = null;
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inStr) {
      if (ch === "\\") { i += 1; continue; }
      if (ch === inStr) inStr = null;
      continue;
    }
    if (ch === '"' || ch === "'" || ch === "`") { inStr = ch; continue; }
    if ("([{".includes(ch)) depth += 1;
    else if (")]}".includes(ch)) depth -= 1;
    else if (ch === "," && depth === 0) {
      parts.push(text.slice(start, i).trim());
      start = i + 1;
    }
  }
  parts.push(text.slice(start).trim());
  return parts.filter((part) => part.length > 0);
}

// Finds `name(` calls and returns their raw argument text.
function findCalls(text, name) {
  const out = [];
  const re = new RegExp(`\\b${name}\\s*\\(`, "g");
  let match;
  while ((match = re.exec(text))) {
    const openIdx = text.indexOf("(", match.index);
    const { argsText, endIdx } = parseBalanced(text, openIdx);
    out.push({ raw: text.slice(match.index, endIdx + 1), argsText });
    re.lastIndex = endIdx;
  }
  return out;
}

// `const NAME = <expr>;` → Map<name, expr> (arrays / helper calls as text)
function collectConsts(src) {
  const map = new Map();
  const re = /^[ \t]*const\s+([A-Za-z_$][\w$]*)\s*=\s*/gm;
  let match;
  while ((match = re.exec(src))) {
    const start = match.index + match[0].length;
    let depth = 0;
    let i = start;
    let inStr = null;
    for (; i < src.length; i += 1) {
      const ch = src[i];
      if (inStr) {
        if (ch === "\\") { i += 1; continue; }
        if (ch === inStr) inStr = null;
        continue;
      }
      if (ch === '"' || ch === "'" || ch === "`") { inStr = ch; continue; }
      if ("([{".includes(ch)) depth += 1;
      else if (")]}".includes(ch)) depth -= 1;
      else if (ch === ";" && depth === 0) break;
    }
    map.set(match[1], src.slice(start, i).trim());
    re.lastIndex = i;
  }
  return map;
}

// Line ranges of top-level `if (...) {` blocks → conditional routes.
function collectConditionalBlocks(lines) {
  const blocks = [];
  for (let i = 0; i < lines.length; i += 1) {
    const header = /^if\s*\((.*)\)\s*\{?\s*$/.exec(lines[i]);
    if (!header) continue;
    let depth = 0;
    let j = i;
    for (; j < lines.length; j += 1) {
      for (const ch of lines[j]) {
        if (ch === "{") depth += 1;
        else if (ch === "}") depth -= 1;
      }
      if (j > i && depth <= 0) break;
    }
    blocks.push({ from: i + 1, to: j + 1, condition: header[1].trim() });
    i = j;
  }
  return blocks;
}

// ============================================================
// Middleware chain analysis → guards
// ============================================================
const IS_MIDDLEWARE = /^(protect|optionalAuth|authorize|requirePermission|requireCustomerLink|enforceSelfCustomer|allowCustomerRead|requireOwnedRow|requireOwnScope)$/;
const SIMPLE_REF = /^[A-Za-z_$][\w$]*(\.[A-Za-z_$][\w$]*)?$/;

function newGuards() {
  return {
    protect: false,
    optionalAuth: false,
    roles: null,
    dynamicRoles: false,
    perms: [],
    // One entry per requirePermission(...) call: the keys inside a call are an
    // OR group ("any of"), separate calls are an AND chain.
    permGroups: [],
    dynamicPerms: false,
    scope: [],
    ownership: false,
    limiters: [],
    uploads: [],
    portalEndpoint: null,
    controller: null,
  };
}

function analyzeChain(text, consts) {
  const guards = newGuards();
  const seen = new Set();

  const addRoles = (roles) => {
    if (!roles.length) return;
    guards.roles = [...new Set([...(guards.roles || []), ...roles])];
  };

  const walk = (expr, depth) => {
    if (!expr || depth > 8) return;

    if (/\bprotect\b/.test(expr)) guards.protect = true;
    if (/\boptionalAuth\b/.test(expr)) guards.optionalAuth = true;

    for (const name of ["authorize", "authorizeSelfOr"]) {
      for (const call of findCalls(expr, name)) {
        const literal = [...call.argsText.matchAll(/["']([a-z_]+)["']/g)].map((m) => m[1]);
        const spreads = [...call.argsText.matchAll(/\.\.\.\s*([A-Za-z_$][\w$]*)/g)].map((m) => m[1]);
        const unresolved = spreads.filter((group) => !ROLE_GROUPS[group]);
        const expanded = spreads.flatMap((group) => ROLE_GROUPS[group] || []);
        if (unresolved.length) guards.dynamicRoles = true;
        addRoles([...new Set([...literal, ...expanded])]);
        if (name === "authorizeSelfOr") guards.scope.push("selfOrRole");
      }
    }

    for (const call of findCalls(expr, "requirePermission")) {
      const keys = [...call.argsText.matchAll(/["']([^"']+)["']/g)].map((m) => m[1]);
      if (keys.length) {
        guards.perms.push(...keys);
        guards.permGroups.push(keys);
      } else guards.dynamicPerms = true;
    }

    for (const call of findCalls(expr, "chainFor")) {
      const id = /["']([A-Za-z0-9_]+)["']/.exec(call.argsText);
      if (id) guards.portalEndpoint = id[1];
    }

    for (const name of ["requireCustomerLink", "enforceSelfCustomer", "allowCustomerRead"]) {
      if (new RegExp(`\\b${name}\\b`).test(expr)) guards.scope.push(name);
    }
    if (/\b(requireOwnedRow|requireOwnScope)\b/.test(expr)) guards.ownership = true;

    for (const m of expr.matchAll(/\b([A-Za-z_$][\w$]*[Ll]imiter)\b/g)) guards.limiters.push(m[1]);
    for (const m of expr.matchAll(/\b(upload[A-Za-z0-9_$]*)\b/g)) guards.uploads.push(m[1]);

    // expand local consts/spreads in place ([...viewChain, x])
    for (const m of expr.matchAll(/\b([A-Za-z_$][\w$]*)\b/g)) {
      const name = m[1];
      if (seen.has(name)) continue;
      const value = consts.get(name);
      if (value === undefined) continue;
      seen.add(name);
      walk(value, depth + 1);
    }
  };

  walk(text, 0);
  guards.perms = [...new Set(guards.perms)];
  guards.scope = [...new Set(guards.scope)];
  guards.limiters = [...new Set(guards.limiters)];
  guards.uploads = [...new Set(guards.uploads)];
  return guards;
}

// Portal routes build their chain at runtime from portalSchema.chainFor(),
// so the schema is the only reliable source for roles/keys/ownership.
function applyPortalSchema(guards, method) {
  if (!guards.portalEndpoint) return null;
  let endpoint = null;
  try {
    endpoint = portalSchema.endpointById(guards.portalEndpoint);
  } catch (error) {
    return { error: error.message };
  }
  if (!endpoint) return { error: "unknown portal endpoint id" };
  guards.protect = true;
  guards.roles = [portalSchema.PORTAL_ROLE];
  guards.perms = [...new Set([portalSchema.PORTAL_BASE_KEY, ...(endpoint.keys || [])])];
  guards.scope = [...new Set([...guards.scope, "requireCustomerLink"])];
  guards.ownership = guards.ownership || (endpoint.ownership || []).length > 0 || endpoint.scope === "own";
  if (endpoint.write) guards.limiters = [...new Set([...guards.limiters, "portalWriteLimiter"])];
  if (endpoint.otp) guards.limiters = [...new Set([...guards.limiters, "otpLimiter"])];
  if (endpoint.upload) guards.uploads = [...new Set([...guards.uploads, "uploadPortalDocumentSingle"])];
  // portalSchema is the runtime source of the chain → the guards above are
  // resolved, not dynamic; keep the matrix free of false "dynamic" warnings.
  guards.dynamicRoles = false;
  guards.dynamicPerms = false;

  return {
    endpoint,
    methodMismatch: endpoint.method !== method ? `${endpoint.method} vs ${method}` : null,
  };
}

function pickController(args) {
  for (let i = args.length - 1; i >= 0; i -= 1) {
    const arg = args[i];
    if (!SIMPLE_REF.test(arg)) continue;
    if (IS_MIDDLEWARE.test(arg)) continue;
    if (/[Ll]imiter$/.test(arg)) continue;
    if (/^upload[A-Za-z0-9_$]*$/.test(arg)) continue;
    return arg;
  }
  return null;
}

// ============================================================
// Expected access per role (source of truth = permission catalog)
// ============================================================
function rolesFromPermissions(permGroups) {
  const groups = permGroups.map((group) => group.filter((key) => PERMISSIONS[key])).filter((group) => group.length);
  const unknown = [...new Set(permGroups.flat())].filter((key) => !PERMISSIONS[key]);
  if (!groups.length) return { roles: null, unknown, forced: [] };
  // requirePermission("a", "b") is "any of", so a role qualifies for a group
  // when it holds at least one key in it; separate groups must all pass.
  const roles = ROLES.filter((role) =>
    groups.every((group) => group.some((key) => PERMISSIONS[key].defaults[role] === true)),
  );
  const forced = ROLES.filter((role) =>
    groups.every((group) => group.some((key) => (PERMISSIONS[key].alwaysOnFor || []).includes(role))),
  );
  return { roles, unknown, forced };
}

function buildExpectations(guards) {
  const groups = guards.permGroups?.length
    ? guards.permGroups
    : guards.perms.length
      ? [guards.perms]
      : [];
  const perms = rolesFromPermissions(groups);
  let allowed = null;
  if (guards.roles) {
    allowed = perms.roles ? guards.roles.filter((role) => perms.roles.includes(role)) : guards.roles;
  } else if (perms.roles) {
    allowed = perms.roles;
  }

  const isProtected = guards.protect && !guards.optionalAuth;
  const expect = {
    anonymous: isProtected ? 401 : "2xx",
  };
  for (const role of ROLES) {
    if (!isProtected) expect[role] = "2xx";
    else expect[role] = allowed === null || allowed.includes(role) ? "2xx" : 403;
  }
  return {
    allowedRoles: isProtected ? allowed ?? [...ROLES] : ["anonymous", ...ROLES],
    unknownPermissions: perms.unknown,
    alwaysOnFor: perms.forced,
    expect,
  };
}


// ============================================================
// Inventory: mounts → routes → annotated endpoints
// ============================================================
const lineOf = (src, index) => src.slice(0, index).split("\n").length;

function mergeGuards(base, extra) {
  const g = { ...base };
  g.protect = base.protect || extra.protect;
  g.optionalAuth = base.optionalAuth || extra.optionalAuth;
  g.dynamicRoles = base.dynamicRoles || extra.dynamicRoles;
  g.dynamicPerms = base.dynamicPerms || extra.dynamicPerms;
  g.ownership = base.ownership || extra.ownership;
  g.perms = [...new Set([...base.perms, ...extra.perms])];
  const groups = [...(base.permGroups || []), ...(extra.permGroups || [])];
  const seenGroups = new Set();
  g.permGroups = groups.filter((group) => {
    const key = group.join("\u0000");
    if (seenGroups.has(key)) return false;
    seenGroups.add(key);
    return true;
  });
  g.scope = [...new Set([...base.scope, ...extra.scope])];
  g.limiters = [...new Set([...base.limiters, ...extra.limiters])];
  g.uploads = [...new Set([...base.uploads, ...extra.uploads])];
  if (!base.roles && extra.roles) g.roles = [...extra.roles];
  else if (base.roles && !extra.roles) g.roles = [...base.roles];
  else if (base.roles && extra.roles) g.roles = base.roles.filter((r) => extra.roles.includes(r));
  return g;
}

function joinPath(mount, routePath) {
  if (!routePath || routePath === "/") return mount;
  const left = mount.endsWith("/") ? mount.slice(0, -1) : mount;
  const right = routePath.startsWith("/") ? routePath : `/${routePath}`;
  return `${left}${right}`;
}

function loadMounts() {
  const serverSrc = read(path.join(backendDir, "server.js"));
  const constToFile = new Map();
  for (const m of serverSrc.matchAll(/const\s+([A-Za-z_$][\w$]*)\s*=\s*require\(\s*["']\.\/routes\/([\w.-]+)["']\s*\)/g)) {
    constToFile.set(m[1], `${m[2]}.js`);
  }
  const mounts = [];
  for (const m of serverSrc.matchAll(/app\.use\(\s*["'](\/api[^"']*)["']\s*,\s*([A-Za-z_$][\w$]*)/g)) {
    const file = constToFile.get(m[2]);
    if (!file) continue;
    mounts.push({ mount: m[1].replace(/\/$/, ""), file });
  }
  return mounts;
}

function collectModule(mount) {
  const filePath = path.join(routesDir, mount.file);
  const src = read(filePath);
  const consts = collectConsts(src);
  const lines = src.split(/\r?\n/);
  const blocks = collectConditionalBlocks(lines);

  // router.use() only guards the routes declared *after* it (userRoutes mounts
  // /check-admin before protect), so keep the position of every router-level
  // middleware and apply it per route by line number.
  const routerUses = [];
  const useRe = /^[ \t]*router\.use\s*\(/gm;
  let useMatch;
  while ((useMatch = useRe.exec(src))) {
    const openIdx = src.indexOf("(", useMatch.index);
    const { argsText, endIdx } = parseBalanced(src, openIdx);
    if (!inBlock(blocks, lineOf(src, useMatch.index))) {
      routerUses.push({ line: lineOf(src, useMatch.index), guards: analyzeChain(argsText, consts) });
    }
    useRe.lastIndex = endIdx;
  }

  // Router-level middleware that is declared before `line` only.
  const routerGuardsAt = (line) => {
    let merged = newGuards();
    for (const use of routerUses) {
      if (use.line >= line) continue;
      merged = mergeGuards(merged, use.guards);
    }
    return merged;
  };

  const endpoints = [];
  const routeRe = /^[ \t]*router\.(get|post|put|patch|delete)\s*\(/gm;
  let match;
  while ((match = routeRe.exec(src))) {
    const verb = match[1].toLowerCase();
    const method = verb.toUpperCase();
    const line = lineOf(src, match.index);
    const openIdx = src.indexOf("(", match.index);
    const { argsText, endIdx } = parseBalanced(src, openIdx);
    const args = splitTopLevelArgs(argsText);
    const pathArg = args.shift() ?? "";
    const literal = /^["']([^"']*)["']$/.exec(pathArg);
    const routePath = literal ? literal[1] : null;

    const guards = mergeGuards(analyzeChain(args.join(", "), consts), routerGuardsAt(line));
    const portal = applyPortalSchema(guards, verb);
    guards.controller = pickController(args);

    const block = inBlock(blocks, line);
    const entry = {
      id: `${method} ${joinPath(mount.mount, routePath)}`,
      module: mount.file.replace(/\.js$/, ""),
      file: mount.file,
      mount: mount.mount,
      method,
      verb,
      path: routePath,
      fullPath: joinPath(mount.mount, routePath),
      controller: guards.controller,
      line,
      conditional: Boolean(block),
      conditionalExpression: block ? block.condition : null,
      guards: {
        protect: guards.protect,
        optionalAuth: guards.optionalAuth,
        roles: guards.roles,
        dynamicRoles: guards.dynamicRoles,
        permissions: guards.perms,
        dynamicPermissions: guards.dynamicPerms,
        scope: guards.scope,
        ownership: guards.ownership,
        limiters: guards.limiters,
        uploads: guards.uploads,
        portalEndpoint: guards.portalEndpoint,
      },
    };
    if (portal?.endpoint) {
      entry.portalSchema = {
        id: entry.guards.portalEndpoint,
        keys: portal.endpoint.keys,
        scope: portal.endpoint.scope,
        write: portal.endpoint.write,
        otp: portal.endpoint.otp,
        upload: portal.endpoint.upload,
        ownership: (portal.endpoint.ownership || []).map((row) => row.model),
        methodMismatch: portal.methodMismatch,
      };
    }
    if (portal?.error) entry.parseError = `portalSchema: ${portal.error}`;
    if (!routePath) entry.parseError = "non-literal route path";
    if (portal?.methodMismatch) entry.parseError = `portalSchema method mismatch (${portal.methodMismatch})`;

    const expected = buildExpectations(guards);
    entry.access = {
      allowedRoles: expected.allowedRoles,
      unknownPermissions: expected.unknownPermissions,
      alwaysOnFor: expected.alwaysOnFor,
      expect: expected.expect,
    };

    if (verb === "get") {
      const skip = SKIP_GETS.find((s) => s.path === entry.fullPath);
      entry.kind = "get";
      entry.executed = !skip;
      if (skip) entry.skip = { reason: skip.reason, note: skip.note };
    } else {
      const cls = classifyWrite({ file: mount.file, method, path: routePath });
      entry.kind = "write";
      entry.writeClass = cls.cls;
      entry.classReason = cls.reason;
      entry.sideEffect = true;
    }

    endpoints.push(entry);
    routeRe.lastIndex = endIdx;
  }
  // Module-level summary (union of every router.use() guard in the file).
  const routerGuards = routerUses.reduce((acc, use) => mergeGuards(acc, use.guards), newGuards());
  return { mount, routerGuards, endpoints };
}

function inBlock(blocks, line) {
  return blocks.find((block) => line >= block.from && line <= block.to) || null;
}


// ============================================================
// Main
// ============================================================
function gitCommit() {
  try {
    return execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: root, encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

function summarizeGuards(guards) {
  return {
    protect: guards.protect,
    roles: guards.roles,
    permissions: guards.perms,
    scope: guards.scope,
    ownership: guards.ownership,
    limiters: guards.limiters,
    uploads: guards.uploads,
  };
}

function main() {
  const mounts = loadMounts();
  const modules = mounts.map(collectModule);
  const endpoints = modules.flatMap((module) => module.endpoints);

  const gets = endpoints.filter((e) => e.kind === "get");
  const writes = endpoints.filter((e) => e.kind === "write");
  const byClass = { A: 0, B: 0, C: 0, D: 0 };
  for (const write of writes) byClass[write.writeClass] += 1;
  const skippedGets = gets.filter((e) => e.skip);
  const executedGets = gets.filter((e) => e.executed);

  const counts = {
    modules: mounts.length,
    handlers: endpoints.length,
    gets: gets.length,
    writes: writes.length,
    writesByClass: byClass,
    getsExecuted: executedGets.length,
    getsSkipped: skippedGets.length,
  };

  const assertions = [];
  const assert = (name, actual, expected) => {
    assertions.push({ name, actual, expected, ok: JSON.stringify(actual) === JSON.stringify(expected) });
  };
  assert("modules", counts.modules, EXPECTED.modules);
  assert("handlers", counts.handlers, EXPECTED.handlers);
  assert("gets", counts.gets, EXPECTED.gets);
  assert("writes", counts.writes, EXPECTED.writes);
  assert("writesByClass", counts.writesByClass, EXPECTED.writesByClass);
  assert("getsExecuted", counts.getsExecuted, EXPECTED.getsExecuted);
  assert("getsSkipped", counts.getsSkipped, EXPECTED.getsSkipped);

  const issues = [];
  for (const entry of endpoints) {
    if (entry.parseError) issues.push({ severity: "error", id: entry.id, issue: entry.parseError });
    if (entry.access.unknownPermissions.length) {
      issues.push({
        severity: "error",
        id: entry.id,
        issue: `unknown permission key(s): ${entry.access.unknownPermissions.join(", ")}`,
      });
    }
    if (entry.guards.dynamicRoles || entry.guards.dynamicPermissions) {
      issues.push({
        severity: "warn",
        id: entry.id,
        issue: "dynamic guard expression — expectations must be pinned by hand in the role matrix",
      });
    }
  }
  const skipPaths = new Set(skippedGets.map((e) => e.fullPath));
  for (const skip of SKIP_GETS) {
    if (!skipPaths.has(skip.path)) {
      issues.push({ severity: "error", id: skip.path, issue: `skip register entry matches no GET (${skip.reason})` });
    }
  }
  const unmounted = fs
    .readdirSync(routesDir)
    .filter((name) => name.endsWith("Routes.js"))
    .filter((name) => !mounts.some((mount) => mount.file === name));
  if (unmounted.length) {
    issues.push({ severity: "error", id: "router-files", issue: `route module(s) not mounted in server.js: ${unmounted.join(", ")}` });
  }

  const matrix = {
    schemaVersion: 1,
    generatedAt: new Date().toISOString(),
    generator: "tools/load-tests/build/build-endpoint-matrix.mjs",
    gitCommit: gitCommit(),
    coverageClaim: {
      inventoriedGets: counts.gets,
      executedGets: counts.getsExecuted,
      skippedGets: counts.getsSkipped,
      note: "147 inventoried = 138 executed + 9 skipped (decision D4: SMS provider / state-changing GET / weather)",
    },
    counts,
    expected: EXPECTED,
    assertions,
    modules: modules.map((module) => ({
      file: module.mount.file,
      mount: module.mount.mount,
      handlers: module.endpoints.length,
      gets: module.endpoints.filter((e) => e.kind === "get").length,
      writes: module.endpoints.filter((e) => e.kind === "write").length,
      routerGuards: summarizeGuards(module.routerGuards),
    })),
    writeClasses: {
      A: writes.filter((w) => w.writeClass === "A").map((w) => w.id),
      B: writes.filter((w) => w.writeClass === "B").map((w) => w.id),
      C: writes.filter((w) => w.writeClass === "C").map((w) => w.id),
      D: writes.filter((w) => w.writeClass === "D").map((w) => w.id),
    },
    skipRegister: skippedGets.map((e) => ({ id: e.id, module: e.module, reason: e.skip.reason, note: e.skip.note })),
    conditional: endpoints
      .filter((e) => e.conditional)
      .map((e) => ({ id: e.id, condition: e.conditionalExpression, line: e.line, file: e.file })),
    issues,
    endpoints,
  };

  report(matrix);

  if (!CHECK_ONLY) {
    fs.mkdirSync(outDir, { recursive: true });
    fs.writeFileSync(path.join(outDir, "endpoint-matrix.json"), `${JSON.stringify(matrix, null, 2)}\n`, "utf8");
    fs.writeFileSync(path.join(outDir, "endpoint-matrix.md"), renderMarkdown(matrix), "utf8");
  }

  const failed = assertions.filter((a) => !a.ok);
  const errors = issues.filter((i) => i.severity === "error");
  if (failed.length || errors.length) process.exitCode = 1;
}


function report(matrix) {
  const c = matrix.counts;
  console.log(
    `[matrix] modules=${c.modules} handlers=${c.handlers} gets=${c.gets} writes=${c.writes} ` +
      `(A${c.writesByClass.A}/B${c.writesByClass.B}/C${c.writesByClass.C}/D${c.writesByClass.D}) ` +
      `executed=${c.getsExecuted} skipped=${c.getsSkipped}`,
  );
  for (const a of matrix.assertions) {
    if (a.ok) console.log(`  PASS ${a.name}=${JSON.stringify(a.actual)}`);
    else console.log(`  FAIL ${a.name}=${JSON.stringify(a.actual)} (expected ${JSON.stringify(a.expected)})`);
  }
  const errors = matrix.issues.filter((issue) => issue.severity === "error");
  const warns = matrix.issues.filter((issue) => issue.severity === "warn");
  if (warns.length) {
    const sample = warns.slice(0, 5).map((w) => w.id).join(", ");
    console.log(`  WARN ${warns.length} (${sample}${warns.length > 5 ? ", …" : ""})`);
  }

  if (errors.length) {
    console.log("  ERRORS:");
    for (const error of errors) console.log(`   - ${error.id}: ${error.issue}`);
  } else {
    console.log("  no blocking issues");
  }
}

const expectCell = (value) => (value === "2xx" ? "ok" : String(value));
const rolesCell = (entry) => {
  if (entry.kind === "get" && entry.access.expect.anonymous === "2xx") return "public";
  if (!entry.guards.roles) {
    if (!entry.guards.permissions.length) return "any-authenticated";
    return entry.access.allowedRoles.length ? entry.access.allowedRoles.join(",") : "nobody";
  }
  return entry.guards.roles.join(",");
};

function renderMarkdown(matrix) {
  const c = matrix.counts;
  const lines = [];
  lines.push("# Endpoint Matrix — SKB-CRM-V 2.0.0");
  lines.push("");
  lines.push("> **Generated file — do not edit by hand.** Regenerate with");
  lines.push("> `node tools/load-tests/build/build-endpoint-matrix.mjs` (add `--check` for CI).");
  lines.push("");
  lines.push(`- generated: \`${matrix.generatedAt}\` · git: \`${matrix.gitCommit || "unknown"}\``);
  lines.push(
    `- inventory: **${c.modules}** routers · **${c.handlers}** handlers · **${c.gets}** GET · **${c.writes}** writes`,
  );
  lines.push(`- writes: A=${c.writesByClass.A} · B=${c.writesByClass.B} · C=${c.writesByClass.C} · D=${c.writesByClass.D}`);
  lines.push(`- coverage claim: ${c.gets} inventoried = ${c.getsExecuted} executed + ${c.getsSkipped} skipped`);
  lines.push("");

  lines.push("## Modules");
  lines.push("");
  lines.push("| module | mount | GET | writes | router-level guards |");
  lines.push("| --- | --- | --- | --- | --- |");
  for (const module of matrix.modules) {
    const guards = module.routerGuards;
    const summary =
      [
        guards.protect ? "protect" : null,
        guards.roles ? `authorize(${guards.roles.join(",")})` : null,
        guards.permissions.length ? "router-permissions" : null,
        guards.scope.join("+") || null,
      ]
        .filter(Boolean)
        .join(" · ") || "—";
    lines.push(`| \`${module.file}\` | \`${module.mount}\` | ${module.gets} | ${module.writes} | ${summary} |`);
  }
  lines.push("");

  lines.push("## Skipped GET endpoints (decision D4 — SMS = skip)");
  lines.push("");
  lines.push("| endpoint | reason | note |");
  lines.push("| --- | --- | --- |");
  for (const skip of matrix.skipRegister) {
    lines.push(`| \`${skip.id}\` | ${skip.reason} | ${skip.note} |`);
  }
  lines.push("");

  lines.push("## Write classes");
  lines.push("");
  lines.push("| class | count | meaning |");
  lines.push("| --- | --- | --- |");
  lines.push(`| A | ${c.writesByClass.A} | run-scoped CRUD, created and deleted by the suite |`);
  lines.push(`| B | ${c.writesByClass.B} | global state: snapshot → write one run-scoped row → restore |`);
  lines.push(`| C | ${c.writesByClass.C} | identity / OTP / queue / multipart: executed once with probe fixtures |`);
  lines.push(`| D | ${c.writesByClass.D} | external, destructive-identity or ACL: **denial asserted only** |`);
  lines.push("");
  for (const cls of ["D", "C", "B", "A"]) {
    const ids = matrix.writeClasses[cls];
    if (!ids.length) continue;
    lines.push(`<details><summary>class ${cls} — ${ids.length} endpoints</summary>`);
    lines.push("");
    for (const id of ids) lines.push(`- \`${id}\``);
    lines.push("");
    lines.push("</details>");
    lines.push("");
  }

  if (matrix.conditional.length) {
    lines.push("## Conditional routes (`if (typeof controller.x === \"function\")`)");
    lines.push("");
    lines.push("| endpoint | condition | file:line |");
    lines.push("| --- | --- | --- |");
    for (const entry of matrix.conditional) {
      lines.push(`| \`${entry.id}\` | \`${entry.condition}\` | ${entry.file}:${entry.line} |`);
    }
    lines.push("");
    lines.push("> These handlers exist only when the controller exports the function.");
    lines.push("> The coverage suite must fail loudly when a conditional route is missing,");
    lines.push("> otherwise a rename would silently shrink coverage.");
    lines.push("");
  }

  lines.push("## Full inventory");
  lines.push("");
  for (const module of matrix.modules) {
    const entries = matrix.endpoints.filter((e) => e.file === module.file);
    lines.push(`### \`${module.mount}\` → \`${module.file}\``);
    lines.push("");
    lines.push("| # | method | path | class | access | anon | sa | ad | sub | ex | cu | cond |");
    lines.push("| --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- | --- |");
    entries.forEach((entry, index) => {
      const cls = entry.kind === "write" ? entry.writeClass : entry.skip ? `skip:${entry.skip.reason}` : "GET";
      const expect = entry.access.expect;
      lines.push(
        `| ${index + 1} | ${entry.method} | \`${entry.path}\` | ${cls} | ${rolesCell(entry)} | ` +
          `${expectCell(expect.anonymous)} | ${expectCell(expect.super_admin)} | ${expectCell(expect.admin)} | ` +
          `${expectCell(expect.sub_admin)} | ${expectCell(expect.expert)} | ${expectCell(expect.customer)} | ` +
          `${entry.conditional ? "yes" : ""} |`,
      );
    });
    lines.push("");
  }

  if (matrix.issues.length) {
    lines.push("## Issues");
    lines.push("");
    for (const issue of matrix.issues) lines.push(`- **${issue.severity}** \`${issue.id}\` — ${issue.issue}`);
    lines.push("");
  }
  return `${lines.join("\n")}\n`;
}

main();

