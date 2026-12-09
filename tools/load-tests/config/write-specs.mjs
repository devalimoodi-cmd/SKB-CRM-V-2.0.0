// ============================================================
// config/write-specs.mjs
// The only hand-written input of 03-write-classes.js (plan §6.3).
// ------------------------------------------------------------
// One entry per executable write endpoint, keyed by "METHOD /path" exactly as
// docs/load-tests/endpoint-matrix.json spells it. build/build-write-plan.mjs
// refuses to run when:
//   * a key here is missing from the matrix (typo, not a silent extra case);
//   * a matrix write has no disposition (spec · delegated · pending · skip);
//   * a `uses` reference has no producer before it.
//
// Pass 1 (this file) covers:
//   * dictionary family — 18 reference tables × POST/PUT/DELETE = 54 cases;
//   * class-D denials — 18 cases, executed with an actor/status the matrix
//     predicts, always against a missing id so a broken guard cannot mutate.
// 04-uploads.js covers all 12 of them (uploads.json); the last one completes the
// portal mobile-change OTP with a challenge staged by build-coverage-plan.
// Remaining families are declared in PENDING_MODULES (pass 2) and the 12
// upload-flagged routes in DELEGATED (04-uploads.js) — so the ledger stays
// honest: 174 = 162 executed + 12 delegated + 0 pending.
// ============================================================
"use strict";

// Actor fallback order. `allow` picks the first role the matrix expects 2xx
// from; `deny` picks the first role the matrix expects 401/403 from.
export const ACTOR_ORDER = Object.freeze({
  allow: ["sa", "ad", "sub", "ex1", "c0001"],
  deny: ["ex1", "sub", "ad", "c0001", "anonymous"],
});

// Path params on a denied route are never resolved (the guard answers first),
// so the safest possible value is an id that cannot exist.
export const MISSING_ID = 999999999;
export const MISSING_ROLE = "expert";

// 18 reference tables behind /api/dictionary/* (schema-current.sql).
// `slug` is the route segment, `table` is the PostgreSQL name; one list keeps
// the plan, the k6 suite and cleanup.mjs in sync.
export const DICTIONARY_TYPES = Object.freeze([
  { slug: "hall-types", table: "hall_types" },
  { slug: "chick-sources", table: "chick_sources" },
  { slug: "chicken-breeds", table: "chicken_breeds" },
  { slug: "cooling-systems", table: "cooling_system_types" },
  { slug: "diseases", table: "diseases" },
  { slug: "feed-types", table: "feed_types" },
  { slug: "feeder-types", table: "feeder_types" },
  { slug: "floor-types", table: "floor_types" },
  { slug: "heating-systems", table: "heating_system_types" },
  { slug: "lighting-systems", table: "lighting_system_types" },
  { slug: "medicines", table: "medicines" },
  { slug: "suggestion-types", table: "suggestion_types" },
  { slug: "vaccines", table: "vaccines" },
  { slug: "ventilation-types", table: "ventilation_types" },
  { slug: "water-inlet-types", table: "water_inlet_types" },
  { slug: "waterer-types", table: "waterer_types" },
  { slug: "unit-statuses", table: "unit_statuses" },
  { slug: "customer-types", table: "customer_types" },
]);

// cleanup.mjs sweeps these tables by run-tag prefix (name is the shared column).
export const DICTIONARY_TABLES = Object.freeze(DICTIONARY_TYPES.map((entry) => entry.table));

// Only chicken_breeds.code is a second required column (varchar(50)).
const DICTIONARY_EXTRA = {
  "chicken-breeds": (tag) => ({ code: `${tag}cb` }),
};

// lt<yyyymmddhhmmss>_ — the same prefix guards.tagged() and cleanup.mjs use.
export function tagFor(runTag) {
  return `lt${String(runTag).replace(/[^0-9]/g, "")}_`;
}

// name/code stay inside varchar(50): 17 (prefix) + 17 (longest slug) + 2.
export function dictionaryName(slug, tag) {
  return `${tag}${slug.replace(/-/g, "_")}`;
}

export function dictionaryBody(slug, kind, tag) {
  if (kind === "delete") return null;
  const name = dictionaryName(slug, tag);
  const extra = DICTIONARY_EXTRA[slug] ? DICTIONARY_EXTRA[slug](tag) : {};
  if (kind === "create") {
    return { name, description: `load-test ${slug}`, sort_order: 1, ...extra };
  }
  return { name: `${name}_u`, description: `load-test ${slug} (updated)`, sort_order: 2, active: true, ...extra };
}


// Class-D routes: the matrix never lets the fallback actor through.
const DENIED_PATHS = Object.freeze([
  "DELETE /api/customers/:id",
  "DELETE /api/users/:id",
  "PUT /api/permissions/roles/:role",
  "POST /api/permissions/roles/:role/reset",
  "PUT /api/permissions/users/:id",
  "DELETE /api/permissions/users/:id",
  "POST /api/sms/verify",
  "POST /api/sms/test",
  "POST /api/sms/send",
  "POST /api/sms/week-register",
  "POST /api/sms/week-reminder",
  "POST /api/sms/flock-reminder",
  "POST /api/sms/send-recipient",
  "POST /api/sms/send-to-customer",
  "POST /api/sms/send-bulk-to-customers",
  "POST /api/sms/log",
  "POST /api/dashboard/send-bulk-sms",
]);

function dictionarySpecs() {
  const specs = {};
  // ✅ chicken-breeds در حلقه نیست: زنجیرهٔ «نژاد ساختگی → استاندارد
  //    وزنی → پاک‌سازی» ترتیب خاص خودش را دارد و جداگانه نوشته می‌شود.
  for (const { slug } of DICTIONARY_TYPES.filter((entry) => entry.slug !== "chicken-breeds")) {
    const ref = `dict:${slug}`;
    specs[`POST /api/dictionary/${slug}`] = {
      family: "dictionary",
      writeClass: "B",
      // class B = global reference data; the DELETE case is the restore proof.
      restoreStrategy: "delete",
      capture: { path: "data.id", as: ref },
      expect: [201],
    };
    specs[`PUT /api/dictionary/${slug}/:id`] = {
      family: "dictionary",
      writeClass: "B",
      uses: [ref],
      expect: [200],
    };
    specs[`DELETE /api/dictionary/${slug}/:id`] = {
      family: "dictionary",
      writeClass: "B",
      uses: [ref],
      expect: [200],
    };
  }

  // ✅ نژاد ساختگی + استاندارد وزنی همان نژاد، سپس پاک‌سازی به همان ترتیب
  const BREED_REF = "dict:chicken-breeds";
  const STANDARD_REF = "breedStandard";
  specs["POST /api/dictionary/chicken-breeds"] = {
    family: "dictionary",
    writeClass: "B",
    restoreStrategy: "delete",
    capture: { path: "data.id", as: BREED_REF },
    expect: [201],
  };
  specs["PUT /api/dictionary/chicken-breeds/:id"] = {
    family: "dictionary",
    writeClass: "B",
    uses: [BREED_REF],
    expect: [200],
  };
  // استاندارد هفتهٔ ۱ روی همین نژاد تازه ساخته می‌شود (نژادهای seed همهٔ
  // هفته‌ها را دارند). مدل بازه‌های ۱..۱۲ / ۱..۱۰۰ / ۰.۰۱..۱۰ را می‌پذیرد.
  specs["POST /api/breed-standards"] = {
    family: "breed-standards",
    writeClass: "A",
    restoreStrategy: "delete",
    uses: [BREED_REF],
    capture: { path: "data.id", as: STANDARD_REF },
    expect: [201],
    // ⚠️ min_weight/max_weight عمداً فرستاده نمی‌شوند: اعتبارسنج `min: 0`
    //    مدل، مقدار معتبر ۰.۱۸ را هم «منفی» می‌بیند (باگ جدا، ثبت‌شده در
    //    سند پلن). این دو فیلد اختیاری‌اند و برای این کیس لازم نیستند.
    body: () => ({
      breed_id: "{{dict:chicken-breeds}}",
      week_number: 1,
      target_weight: 0.2,
      source_type: "user",
      source_description: "load-test",
    }),
  };
  specs["PUT /api/breed-standards/:id"] = {
    family: "breed-standards",
    writeClass: "A",
    uses: [STANDARD_REF],
    expect: [200],
    body: () => ({ target_weight: 0.22 }),
  };
  specs["DELETE /api/breed-standards/:id"] = {
    family: "breed-standards",
    writeClass: "A",
    uses: [STANDARD_REF],
    expect: [200],
  };
  specs["DELETE /api/dictionary/chicken-breeds/:id"] = {
    family: "dictionary",
    writeClass: "B",
    uses: [BREED_REF],
    expect: [200],
  };

  return specs;
}

function deniedSpecs() {
  const specs = {};
  for (const id of DENIED_PATHS) specs[id] = { family: "denied", writeClass: "D", expect: [403] };
  return specs;
}

// Bootstrap route: unauthenticated by design, and the seeded database already
// has a super_admin, so the controller answers 400 before any insert. The body
// is complete and tag-prefixed so a regression would still be removable by
// cleanup.mjs (users.username LIKE 'lt<tag>_%').
export const SETUP_ADMIN_SPEC = Object.freeze({
  family: "denied",
  writeClass: "D",
  actor: "anonymous",
  expect: [400],
  basis: "bootstrap already completed — 400 before insert",
  body: (tag) => ({
    first_name: "Load",
    last_name: "Test",
    username: `${tag}setup`,
    email: `${tag}setup@example.test`,
    password: "LoadTest!123",
    mobile_number: "09120000000",
  }),
});

// ------------------------------------------------------------------
// Pass 2 — farm chain: scratch unit → scratch hall → four detail rows.
// ------------------------------------------------------------
// Every case after the first one references a captured id, so the suite
// never touches a seeded row: the unit and the hall are created here and
// deleted at the end of the chain, and each detail upsert is undone by its
// own DELETE. `{{customerId}}` is a seeded fixture (plan.fixtures) that the
// k6 runner resolves from the fixture map.
// ------------------------------------------------------------------
function farmChainSpecs() {
  const specs = {};

  specs["POST /api/units"] = {
    family: "farm",
    writeClass: "A",
    restoreStrategy: "delete",
    capture: { path: "data.id", as: "unit" },
    expect: [201],
    body: (tag) => ({
      customer_personal_information_id: "{{customerId}}",
      unit_name: `${tag}unit`,
      address: "load-test scratch address",
      hall_count: 1,
      capacity: 1000,
      manager_name: "Load Test",
      manager_phone: "09120000000",
    }),
  };

  specs["PUT /api/units/:id"] = {
    family: "farm",
    writeClass: "A",
    uses: ["unit"],
    expect: [200],
    body: (tag) => ({ unit_name: `${tag}unit_u`, capacity: 1100, manager_name: "Load Test" }),
  };

  specs["POST /api/halls"] = {
    family: "farm",
    writeClass: "A",
    restoreStrategy: "delete",
    uses: ["unit"],
    capture: { path: "data.id", as: "hall" },
    expect: [201],
    body: (tag) => ({
      customer_id: "{{customerId}}",
      unit_id: "{{unit}}",
      hall_name: `${tag}hall`,
      nominal_capacity: 1000,
    }),
  };

  specs["PUT /api/halls/:id"] = {
    family: "farm",
    writeClass: "A",
    uses: ["hall"],
    expect: [200],
    body: (tag) => ({ hall_name: `${tag}hall_u`, nominal_capacity: 1200 }),
  };

  // Four detail upserts (200 when the row already existed, 201 when created).
  const details = [
    ["POST /api/hall-physical-info", "hallPhysical", { length: 10, width: 5, height: 3, area: 50, notes: "load-test" }],
    ["POST /api/hall-systems", "hallSystem", { fan_count: 2, heater_count: 1, notes: "load-test", items: [{ category: "fan", quantity: 2, spec: "lt" }] }],
    ["POST /api/hall-water-feed", "hallWater", { water_lines_count: 2, feed_lines_count: 2, notes: "load-test" }],
    ["POST /api/hall-hygiene", "hallHygiene", { last_wash_date: "2026-01-01", last_disinfect_date: "2026-01-02", disinfectant_type: "load-test", description: "load-test" }],
  ];
  for (const [id, ref, values] of details) {
    specs[id] = {
      family: "farm",
      writeClass: "B",
      uses: ["hall"],
      capture: { path: "data.id", as: ref },
      expect: [200, 201],
      body: () => ({ hall_id: "{{hall}}", ...values }),
    };
  }

  // Toggles after the writes, so an inactive row never blocks a detail upsert.
  specs["PUT /api/halls/toggle-status/:id"] = {
    family: "farm",
    writeClass: "A",
    uses: ["hall"],
    expect: [200],
    body: () => ({ is_active: false }),
  };

  specs["PUT /api/units/toggle-status/:id"] = {
    family: "farm",
    writeClass: "A",
    uses: ["unit"],
    expect: [200],
    body: () => ({ is_active: false }),
  };

  // Undo the details, then the scratch hall, then the scratch unit.
  const deletes = [
    ["DELETE /api/hall-physical-info/:id", "hallPhysical"],
    ["DELETE /api/hall-systems/:id", "hallSystem"],
    ["DELETE /api/hall-water-feed/:id", "hallWater"],
    ["DELETE /api/hall-hygiene/:id", "hallHygiene"],
  ];
  for (const [id, ref] of deletes) {
    specs[id] = { family: "farm", writeClass: "B", uses: [ref], expect: [200] };
  }

  specs["DELETE /api/halls/:id"] = {
    family: "farm",
    writeClass: "A",
    uses: ["hall"],
    expect: [200],
  };

  specs["DELETE /api/units/:id"] = {
    family: "farm",
    writeClass: "A",
    uses: ["unit"],
    expect: [200],
  };

  return specs;
}
// ------------------------------------------------------------------
// Pass 2 — batch 1: release notes (6) + site content (2) + settings (1).
// ------------------------------------------------------------
// The release chain is a real lifecycle: draft → patch → publish → seen →
// archive → delete, all on a version number derived from the clock so a
// second run in the same minute cannot collide with a leaked draft (any
// residue is also removable by cleanup.mjs through the tag-prefixed title).
// Site content and settings are class C: they write a value that equals the
// shipped default, so the write is observable without changing behaviour.
// ------------------------------------------------------------------
function pass2BatchOneSpecs() {
  const specs = {};
  const rel = { family: "releases" };

  specs["POST /api/releases"] = {
    ...rel,
    writeClass: "A",
    restoreStrategy: "delete",
    capture: { path: "data.release.id", as: "release" },
    expect: [201],
    body: (tag) => {
      const now = new Date();
      const start = new Date(now.getFullYear(), 0, 0);
      const dayOfYear = Math.floor((now - start) / 86400000);
      const secondOfDay =
        now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
      return {
        // 1–3 digits per part (isValidVersion), unique per second.
        version: `99.${dayOfYear}.${secondOfDay % 999}`,
        title: `${tag}release`,
        description: "load-test release note",
        audience: "all",
        items: [
          {
            category: "new",
            title: `${tag}item`,
            description: "load-test item",
            sort_order: 1,
          },
        ],
      };
    },
  };

  specs["PATCH /api/releases/:id"] = {
    ...rel,
    writeClass: "A",
    uses: ["release"],
    expect: [200],
    body: (tag) => ({ title: `${tag}release_u` }),
  };

  specs["POST /api/releases/:id/publish"] = {
    ...rel,
    writeClass: "A",
    uses: ["release"],
    expect: [200],
  };

  // «دیده شد» only makes sense while the release is visible, so it runs
  // between publish and archive.
  specs["POST /api/releases/:id/seen"] = {
    ...rel,
    writeClass: "C",
    uses: ["release"],
    expect: [200],
    body: () => ({ dont_show_again: false }),
  };

  specs["POST /api/releases/:id/archive"] = {
    ...rel,
    writeClass: "A",
    uses: ["release"],
    expect: [200],
  };

  specs["DELETE /api/releases/:id"] = {
    ...rel,
    writeClass: "A",
    uses: ["release"],
    expect: [200],
  };

  // page.help carries only the help-page copy, so re-writing the defaults and
  // then resetting them is behaviour-neutral.
  specs["PUT /api/site-content/:key"] = {
    family: "site-content",
    writeClass: "C",
    pathParams: { key: "page.help" },
    expect: [200],
    body: () => ({ value: {} }),
  };

  specs["POST /api/site-content/:key/reset"] = {
    family: "site-content",
    writeClass: "C",
    pathParams: { key: "page.help" },
    expect: [200],
  };

  // loader_style already defaults to "classic": the write is real but the
  // effective configuration does not change.
  specs["PUT /api/settings/:key"] = {
    family: "settings",
    writeClass: "C",
    pathParams: { key: "loader_style" },
    expect: [200],
    body: () => ({ value: "classic" }),
  };

  return specs;
}
// ------------------------------------------------------------------
// Pass 2 — batch 2: suggestions (6) + bookmarks (4) + dashboard hide (1).
// ------------------------------------------------------------
// The suggestion chain is customer-scoped: the creator is pinned to c0001 so
// `reply`/`read` (which look the row up by `user_id = req.user.id`) hit the
// same thread; the admin side (admin-reply, patch, delete) runs as sa.
// `DELETE /api/suggestions/:id/messages/:messageId` stays pending: no
// response exposes a message id that the plan could capture.
// ------------------------------------------------------------------
function pass2BatchTwoSpecs() {
  const specs = {};
  const sug = (extra) => ({ family: "suggestions", ...extra });

  specs["POST /api/suggestions"] = sug({
    writeClass: "A",
    actor: "c0001",
    restoreStrategy: "delete",
    capture: { path: "data.id", as: "suggestion" },
    expect: [201],
    body: (tag) => ({
      subject: "suggestion",
      title: `${tag}suggestion`,
      body: "load-test suggestion body",
      page_url: "#/tickets",
    }),
  });

  specs["POST /api/suggestions/:id/reply"] = sug({
    writeClass: "A",
    actor: "c0001",
    uses: ["suggestion"],
    expect: [200, 201],
    body: () => ({ body: "load-test customer reply" }),
  });

  specs["POST /api/suggestions/:id/read"] = sug({
    writeClass: "C",
    actor: "c0001",
    uses: ["suggestion"],
    expect: [200],
  });

  specs["POST /api/suggestions/:id/admin-reply"] = sug({
    writeClass: "A",
    actor: "sa",
    uses: ["suggestion"],
    expect: [200, 201],
    body: () => ({ body: "load-test admin reply" }),
  });

  specs["PATCH /api/suggestions/:id"] = sug({
    writeClass: "A",
    actor: "sa",
    uses: ["suggestion"],
    expect: [200],
    body: () => ({ status: "in_progress" }),
  });

  specs["DELETE /api/suggestions/:id"] = sug({
    writeClass: "A",
    actor: "sa",
    uses: ["suggestion"],
    expect: [200],
  });

  // --- bookmarks: create → patch → status → delete -------------------
  const bm = (extra) => ({ family: "bookmarks", ...extra });
  specs["POST /api/bookmarks"] = bm({
    writeClass: "A",
    restoreStrategy: "delete",
    capture: { path: "data.id", as: "bookmark" },
    expect: [201],
    body: (tag) => ({
      title: `${tag}bookmark`,
      description: "load-test bookmark",
      type: "bookmark",
      customer_id: "{{customerId}}",
      priority: "medium",
    }),
  });
  specs["PUT /api/bookmarks/:id"] = bm({
    writeClass: "A",
    uses: ["bookmark"],
    expect: [200],
    body: (tag) => ({ title: `${tag}bookmark_u`, priority: "high" }),
  });
  specs["PATCH /api/bookmarks/:id/status"] = bm({
    writeClass: "A",
    uses: ["bookmark"],
    expect: [200],
    // validStatuses: active | read | completed | archived | cancelled
    body: () => ({ status: "completed" }),
  });
  specs["DELETE /api/bookmarks/:id"] = bm({
    writeClass: "A",
    uses: ["bookmark"],
    expect: [200],
  });

  // --- dashboard: hide a seeded flock (flag only, no row deleted) ----
  specs["DELETE /api/dashboard/flock/:flockId/hide"] = {
    family: "dashboard",
    writeClass: "C",
    actor: "sa",
    pathParams: { flockId: "{{flockId}}" },
    expect: [200],
  };

  return specs;
}
// ------------------------------------------------------------------
// Pass 2 — batch 3: breed weight standards (3) + presence (2).
// ------------------------------------------------------------
// `breed_id` is a seeded fixture (plan.fixtures.breedId). Week 999 is outside
// every seeded curve, so the create cannot collide with real data, and the
// chain deletes the row it created.
// Presence endpoints carry no body and only touch the caller's own heartbeat.
// ------------------------------------------------------------------
function pass2BatchThreeSpecs() {
  const specs = {};

  // ⏳ breed standards stay pending: POST /api/breed-standards answers 500 on
  //    the seeded breed (needs a DB-level look at breed_weight_standards).
  specs["POST /api/presence/heartbeat"] = {
    family: "presence",
    writeClass: "C",
    expect: [200],
  };

  specs["POST /api/presence/offline"] = {
    family: "presence",
    writeClass: "C",
    expect: [200],
  };

  return specs;
}
// ------------------------------------------------------------------
// Pass 2 — sessions (2).
// ------------------------------------------------------------
// `auth.js` only checks `user_sessions` when the JWT carries a `sid`, and the
// fixture tokens never do, so closing sessions cannot invalidate them. The
// revoke case targets a probe row inserted by make-jwt (`probeSessionId`),
// and revoke-all targets the seeded expert user.
// ------------------------------------------------------------------
function pass2SessionsSpecs() {
  return {
    "POST /api/sessions/:id/revoke": {
      family: "sessions",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeSessionId}}" },
      expect: [200],
    },
    "POST /api/sessions/users/:userId/revoke-all": {
      family: "sessions",
      writeClass: "A",
      actor: "sa",
      pathParams: { userId: "{{staffUserId}}" },
      expect: [200],
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — unit experts (3): add → update → delete on a seeded unit.
// ------------------------------------------------------------
// The expert row is created by this chain and removed by it, so the seeded
// unit ends exactly as it started; `unitId` comes from plan.fixtures.
// ------------------------------------------------------------------
function pass2UnitExpertsSpecs() {
  return {
    "POST /api/units/:unitId/experts": {
      family: "unit-experts",
      writeClass: "A",
      restoreStrategy: "delete",
      pathParams: { unitId: "{{unitId}}" },
      capture: { path: "data.id", as: "unitExpert" },
      expect: [201],
      body: (tag) => ({
        expert_name: `${tag}expert`,
        expert_phone: "09120000000",
        expert_role: "load-test",
      }),
    },
    "PUT /api/units/:unitId/experts/:expertId": {
      family: "unit-experts",
      writeClass: "A",
      uses: ["unitExpert"],
      pathParams: { unitId: "{{unitId}}", expertId: "{{unitExpert}}" },
      expect: [200],
      body: (tag) => ({ expert_name: `${tag}expert_u` }),
    },
    "DELETE /api/units/:unitId/experts/:expertId": {
      family: "unit-experts",
      writeClass: "A",
      uses: ["unitExpert"],
      pathParams: { unitId: "{{unitId}}", expertId: "{{unitExpert}}" },
      expect: [200],
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — visit reports (2 of 3): status change → delete.
// ------------------------------------------------------------
// The report is a probe row inserted by build-coverage-plan (`probeVisitId`)
// and removed by this chain, so the seeded reports (and the GET golden that
// depends on them) are untouched. The attachment delete stays pending: it
// needs a stored file row that only 04-uploads.js can create.
// ------------------------------------------------------------------
function pass2VisitReportsSpecs() {
  return {
    "PUT /api/visit-reports/:id/status": {
      family: "visit-reports",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeVisitId}}" },
      expect: [200],
      body: () => ({ status: "read" }),
    },
    "DELETE /api/visit-reports/:id": {
      family: "visit-reports",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeVisitId}}" },
      expect: [200],
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — staff user admin (7 of 12), all against a probe user.
// ------------------------------------------------------------
// probeUserId is inserted by build-coverage-plan (idempotent by username) and
// its password is reset to the base hash on every run, so change-password is
// repeatable. Login/OTP (4) need a live challenge; DELETE /users/:id is
// already covered as a delegated case.
// ------------------------------------------------------------------
function pass2StaffUserSpecs() {
  return {
    "PUT /api/users/:id/online-status": {
      family: "staff-users",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeUserId}}" },
      expect: [200],
      body: () => ({ online_status: true }),
    },
    "PATCH /api/users/:id/online-status": {
      family: "staff-users",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeUserId}}" },
      expect: [200],
      body: () => ({ online_status: false }),
    },
    "PUT /api/users/:id/preferences": {
      family: "staff-users",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeUserId}}" },
      expect: [200],
      body: () => ({ theme: "light" }),
    },
    "POST /api/users/:id/unlock": {
      family: "staff-users",
      writeClass: "C",
      actor: "sa",
      pathParams: { id: "{{probeUserId}}" },
      expect: [200],
    },
    "POST /api/users/:id/reset-token": {
      family: "staff-users",
      writeClass: "C",
      actor: "sa",
      pathParams: { id: "{{probeUserId}}" },
      expect: [200],
    },
    "PUT /api/users/:id/change-password": {
      family: "staff-users",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeUserId}}" },
      expect: [200],
      body: () => ({ currentPassword: "LtProbe#2026", newPassword: "LtProbe#2027" }),
    },
    "PATCH /api/users/:id": {
      family: "staff-users",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeUserId}}" },
      expect: [200],
      body: () => ({ first_name: "ltprobe" }),
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — login / OTP (4 of 4), denial-only.
// ------------------------------------------------------------
// The happy path needs a live OTP challenge and the code from the sandbox SMS
// sink, which the suite cannot read. These four therefore assert that a bogus
// challenge, code or credential is refused — any 2xx counts as a mismatch, so
// the surface is still pinned without touching the login state machine.
// ------------------------------------------------------------------
function pass2LoginDenialSpecs() {
  return {
    "POST /api/users/login": {
      family: "auth-login",
      writeClass: "D",
      expect: [400, 401, 404, 422],
      body: () => ({ username: "lt_nonexistent_user", password: "wrong-password" }),
    },
    "POST /api/users/login/verify": {
      family: "auth-login",
      writeClass: "D",
      expect: [400, 401, 404, 422],
      body: () => ({ token: "bogus", login_token: "bogus", code: "000000" }),
    },
    "POST /api/users/login/resend": {
      family: "auth-login",
      writeClass: "D",
      expect: [400, 401, 404, 422],
      body: () => ({ token: "bogus", login_token: "bogus" }),
    },
    "POST /api/users/login/cancel": {
      family: "auth-login",
      writeClass: "D",
      expect: [400, 401, 404, 422],
      body: () => ({ token: "bogus", login_token: "bogus" }),
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — chick placement status (4 of 7).
// ------------------------------------------------------------
// build-coverage-plan inserts a probe placement (flock_number 990001, inactive)
// and the chain walks it through activate → deactivate → toggle → DELETE, so it
// ends where it started: no row, no drift. `POST /api/chick-placements`,
// `PUT /:id` and `DELETE /group/:flockId` stay pending (bodies/flock groups).
// ------------------------------------------------------------------
function pass2PlacementStatusSpecs() {
  return {
    "PUT /api/chick-placements/activate/:id": {
      family: "chick-placements",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probePlacementId}}" },
      expect: [200],
    },
    "PUT /api/chick-placements/deactivate/:id": {
      family: "chick-placements",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probePlacementId}}" },
      expect: [200],
    },
    "PUT /api/chick-placements/:id/toggle-status": {
      family: "chick-placements",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probePlacementId}}" },
      expect: [200],
      // بدنه الزامی است: نبود is_active در کنترلر به 500 می‌انجامد (نه 400)
      body: () => ({ is_active: true }),
    },
    "DELETE /api/chick-placements/:id": {
      family: "chick-placements",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probePlacementId}}" },
      expect: [200],
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — flock lifecycle (4 of 18): create → update → status →
// group delete. `PUT /:id/end` stays pending: it requires status="active", and
// ------------------------------------------------------------
// `POST /api/flocks` mints the row (id captured as `flock`), the four writes
// below walk it, and `DELETE /api/chick-placements/group/:flockId` removes the
// whole group, so the seeded flocks stay untouched. flock_number is left out on
// purpose: createFlock allocates the next free number per (customer, unit).
// ------------------------------------------------------------------
function pass2FlockSpecs() {
  const id = { id: "{{flock}}" };
  return {
    "POST /api/flocks": {
      family: "flocks",
      writeClass: "A",
      actor: "sa",
      capture: { path: "data.id", as: "flock" },
      expect: [201],
      body: () => ({
        customer_id: "{{customerId}}",
        unit_id: "{{unitId}}",
        placement_date: new Date().toISOString().slice(0, 10),
        notes: "load-test probe",
      }),
    },
    "PUT /api/flocks/:id": {
      family: "flocks",
      writeClass: "A",
      actor: "sa",
      uses: ["flock"],
      pathParams: id,
      expect: [200],
      body: () => ({ notes: "load-test probe (updated)" }),
    },
    "PUT /api/flocks/:id/status": {
      family: "flocks",
      writeClass: "A",
      actor: "sa",
      uses: ["flock"],
      pathParams: id,
      expect: [200],
      body: () => ({ status: "inactive" }),
    },
    "DELETE /api/chick-placements/group/:flockId": {
      family: "flocks",
      writeClass: "A",
      actor: "sa",
      uses: ["flock"],
      pathParams: { flockId: "{{flock}}" },
      expect: [200],
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — weekly records (3 of 3): create → update → delete.
// ------------------------------------------------------------
// Registered FIRST on purpose: the farm chain later flips placement/unit
// activity, and `POST /api/weekly` refuses an inactive flock. The chain runs
// on a dedicated active probe placement (flock_number 990002) that
// build-coverage-plan recreates on every build, and deletes its own weekly row.
// ------------------------------------------------------------------
function pass2WeeklySpecs() {
  return {
    "POST /api/weekly": {
      family: "weekly",
      writeClass: "A",
      actor: "sa",
      capture: { path: "data.id", as: "weeklyProbe" },
      expect: [201],
      body: () => ({
        customer_id: "{{customerId}}",
        hall_id: "{{probeActiveHallId}}",
        chick_placement_id: "{{probeActivePlacementId}}",
        week_start_date: new Date().toISOString().slice(0, 10),
        week_end_date: new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10),
        week_number: 1,
        flock_age_days: 7,
        weekly_mortality: 0,
        weekly_weight: 0.5,
      }),
    },
    "PUT /api/weekly/:id": {
      family: "weekly",
      writeClass: "A",
      actor: "sa",
      uses: ["weeklyProbe"],
      pathParams: { id: "{{weeklyProbe}}" },
      expect: [200],
      body: () => ({
        customer_id: "{{customerId}}",
        hall_id: "{{probeActiveHallId}}",
        chick_placement_id: "{{probeActivePlacementId}}",
        week_start_date: new Date().toISOString().slice(0, 10),
        week_end_date: new Date(Date.now() + 6 * 86400000).toISOString().slice(0, 10),
        week_number: 1,
        flock_age_days: 7,
        weekly_mortality: 1,
        weekly_weight: 0.55,
      }),
    },
    "DELETE /api/weekly/:id": {
      family: "weekly",
      writeClass: "A",
      actor: "sa",
      uses: ["weeklyProbe"],
      pathParams: { id: "{{weeklyProbe}}" },
      expect: [200],
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — customer lifecycle (4 of the 8 in customerRegistrationRoutes).
// ------------------------------------------------------------
// `POST /api/customers/register` mints a probe customer whose full_name/email
// carry the run tag, so `cleanup.mjs` already sweeps it (its last step matches
// `left(email, length(lt<tag>_)) = lt<tag>_`) and the follow-up cases touch only
// that row: register → edit → disable → enable. Deletion is deliberately not
// part of the chain: `DELETE /api/customers/:id` is a class-D denial spec (only
// the super admin may delete), so the probe row waits for cleanup instead of
// hijacking the denied case.
// ------------------------------------------------------------------
function pass2CustomerSpecs() {
  // One value per build: the run tag is frozen inside coverage-plan.json, so a
  // leftover probe customer from an earlier run would collide on the unique
  // mobile_number/email columns. Deriving both from Date.now() keeps the row
  // fresh while `left(email, length(tag)) = tag` still lets cleanup.mjs sweep
  // every previous probe customer.
  const unique = String(Date.now()).slice(-9);
  // validateCustomerData() runs the same required-field list for create and
  // update, so the edit body repeats every field instead of sending a patch.
  const customerBody = (tag, suffix) => ({
    full_name: `${tag}probe_customer`,
    farm_name: `${tag}farm${suffix}`,
    mobile_number: `09${unique}`,
    province: "تهران",
    county: "تهران",
    farm_address: "load-test farm address",
    postal_code: "1111111111",
    experience_years: "5",
    education_level: "کارشناسی",
    sales_department: "فروش",
    gender: "male",
    email: `${tag}probe${unique}@loadtest.local`,
    customer_type_id: "{{regCustomerTypeId}}",
  });
  return {
    "POST /api/customers/register": {
      family: "customerRegistration",
      writeClass: "A",
      actor: "sa",
      capture: { path: "data.id", as: "probeCustomer" },
      expect: [201],
      body: (tag) => customerBody(tag, ""),
    },
    "PUT /api/customers/:id": {
      family: "customerRegistration",
      writeClass: "A",
      actor: "sa",
      uses: ["probeCustomer"],
      pathParams: { id: "{{probeCustomer}}" },
      expect: [200],
      body: (tag) => customerBody(tag, "_u"),
    },
    "PUT /api/customers/:id/disable": {
      family: "customerRegistration",
      writeClass: "A",
      actor: "sa",
      uses: ["probeCustomer"],
      pathParams: { id: "{{probeCustomer}}" },
      expect: [200],
      // Empty JSON body: the controller destructures req.body before falling
      // back to the path suffix, and a bodyless PUT leaves it undefined.
      body: () => ({}),
    },
    "PUT /api/customers/:id/enable": {
      family: "customerRegistration",
      writeClass: "A",
      actor: "sa",
      uses: ["probeCustomer"],
      pathParams: { id: "{{probeCustomer}}" },
      expect: [200],
      body: () => ({}),
    },
  };
}

// ------------------------------------------------------------------
// Pass 2 — logout (1 case, registered last on purpose).
// ------------------------------------------------------------
// `POST /api/users/logout` revokes the caller session, so it must run after
// every other staff case. Tokens minted by make-jwt carry no `sid` claim, so
// auth.js skips the session lookup and a revoked token cannot 401 the rest of
// the plan — the 200 here proves the route, not the revocation.
// ------------------------------------------------------------------
function pass2LogoutSpecs() {
  return {
    "POST /api/users/logout": {
      family: "user",
      writeClass: "C",
      actor: "sa",
      expect: [200],
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — placement → completion → flock-end chain (7 cases).
// ------------------------------------------------------------
// One scratch placement drives five endpoints without touching seeded rows:
// `build-coverage-plan` keeps a free hall (`freeHallId`/`freeUnitId` — no
// active placement in it) plus an inactive probe row 990003 for the PUT, and
// the chain ends with the flock deactivated by `PUT /api/flocks/:id/end`.
// ------------------------------------------------------------
//  • POST /api/chick-placements    → creates the flock + an active placement
//                                   (captures the flock id for the rest)
//  • PUT  /api/chick-placements/:id → rewrites the inactive probe row
//  • POST /complete-periods         → unit_ids resolves the active flock
//  • POST /complete-flock           → is_update:true (flock already completed)
//  • PUT/DELETE /flock-completions/:id → edit, then delete (restores flock)
//  • PUT  /api/flocks/:id/end       → the restored flock is active again
// ------------------------------------------------------------------
function pass2PlacementChainSpecs() {
  const today = new Date().toISOString().slice(0, 10);
  const sharedData = {
    completion_date: today,
    slaughter_date: today,
    notes: "load-test completion",
  };
  return {
    "POST /api/chick-placements": {
      family: "placementChain",
      writeClass: "A",
      actor: "sa",
      capture: { path: "data.flock.id", as: "chainFlock" },
      expect: [201],
      body: () => ({
        customer_id: "{{customerId}}",
        unit_id: "{{freeUnitId}}",
        hall_id: "{{freeHallId}}",
        placement_date: today,
        // validateChickPlacement() requires source, breed, weight and count —
        // the two ids come from the seeded reference data via plan.fixtures.
        chick_source_id: "{{chickSourceId}}",
        breed_id: "{{breedId}}",
        avg_initial_weight: 0.042,
        total_chicks_count: 1200,
        chick_age_on_arrival: 1,
        start_new_flock: true,
      }),
    },
    "PUT /api/chick-placements/:id": {
      family: "placementChain",
      writeClass: "A",
      actor: "sa",
      // The probe row (990003) is inactive, so the edit cannot disturb a live
      // period and the chain keeps exactly one active placement per hall.
      pathParams: { id: "{{chainPlacementId}}" },
      expect: [200],
      body: () => ({ total_chicks_count: 1300, chick_age_on_arrival: 2 }),
    },
    "POST /api/flock-completions/complete-periods": {
      family: "completion",
      writeClass: "A",
      actor: "sa",
      expect: [201],
      // unit_ids resolves every active flock of the scratch unit — that is the
      // flock the POST above just created, so no flock id has to be captured
      // twice (a case can only capture one path).
      body: () => ({ unit_ids: ["{{freeUnitId}}"], shared_data: sharedData }),
    },
    "POST /api/flock-completions/complete-flock": {
      family: "completion",
      writeClass: "A",
      actor: "sa",
      uses: ["chainFlock"],
      capture: { path: "data.results.0.completion_id", as: "chainCompletion" },
      expect: [200],
      // is_update:true — complete-periods already closed this flock.
      body: () => ({
        flock_ids: ["{{chainFlock}}"],
        is_update: true,
        shared_data: sharedData,
      }),
    },
    "PUT /api/flock-completions/:id": {
      family: "completion",
      writeClass: "A",
      actor: "sa",
      uses: ["chainCompletion"],
      pathParams: { id: "{{chainCompletion}}" },
      expect: [200],
      body: () => ({ notes: "load-test completion (updated)" }),
    },
    "DELETE /api/flock-completions/:id": {
      family: "completion",
      writeClass: "A",
      actor: "sa",
      uses: ["chainCompletion"],
      pathParams: { id: "{{chainCompletion}}" },
      expect: [200],
    },
    "PUT /api/flocks/:id/end": {
      family: "flock",
      writeClass: "A",
      actor: "sa",
      uses: ["chainFlock"],
      pathParams: { id: "{{chainFlock}}" },
      expect: [200],
      body: () => ({ status: "completed", notes: "load-test end" }),
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — two deletes that need a row only the harness can stage.
// ------------------------------------------------------------
// `build-coverage-plan` inserts an attachment row whose file is absent (the
// controller tolerates that: it unlinks only when fs.existsSync is true) and a
// suggestion + first message, so both DELETEs exercise the real controller
// instead of a 404. The probe rows are re-created on every build.
// ------------------------------------------------------------------
function pass2DeleteProbeSpecs() {
  return {
    "DELETE /api/visit-reports/attachment/:id": {
      family: "visitReport",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probeAttachmentId}}" },
      expect: [200],
    },
    "DELETE /api/suggestions/:id/messages/:messageId": {
      family: "suggestion",
      writeClass: "A",
      actor: "sa",
      pathParams: {
        id: "{{probeSuggestionId}}",
        messageId: "{{probeMessageId}}",
      },
      expect: [200],
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — registration review settings (1 case, idempotent).
// ------------------------------------------------------------
// The endpoint only writes `registration_auto_approve`. The dataset has no row
// for it, so sending `false` (the default the code already applies when the row
// is absent) proves the route and the permission without changing behaviour:
// auto-approve stays off, so no user/customer is created behind our back.
// `POST /api/registrations` itself stays pending: public registration is closed
// (`registration_enabled` has no row ⇒ `isRegistrationEnabled(null) === false`),
// and opening it is an operator decision, not a test fixture.
// ------------------------------------------------------------------
function pass2RegistrationSettingsSpecs() {
  return {
    "PUT /api/registrations/settings": {
      family: "registration",
      writeClass: "C",
      actor: "sa",
      expect: [200],
      body: () => ({ auto_approve: false }),
    },
  };
}
// ------------------------------------------------------------------
// Pass 2 — the two review queues (5 cases).
// ------------------------------------------------------------
// Registration queue: `build-coverage-plan` turns the `registration_enabled`
// flag on (and cleanup removes the row again) plus one pending request for the
// approve case; the create case mints its own pending request and the reject
// case closes it. Usernames/emails carry a per-build suffix so a second run
// cannot collide, and cleanup.mjs sweeps every `lt<tag>_` registration row.
//
// Portal requests: two probe rows (`unit_create`) — one approved (creates a
// tagged unit that cleanup removes with the customer scope) and one rejected.
// ------------------------------------------------------------------
function pass2ReviewQueueSpecs() {
  const unique = String(Date.now()).slice(-6);
  const password = "LoadTest!2345";
  return {
    "POST /api/registrations": {
      family: "registration",
      writeClass: "C",
      actor: "anonymous",
      // publicRequestView() answers { status, auto_approved, message } — no id,
      // so the reject case closes the probe row that build stages instead.
      expect: [200, 201],
      body: (tag) => ({
        first_name: "lt",
        last_name: "probe",
        username: `${tag}probe_reg_${unique}`,
        email: `${tag}probe_reg_${unique}@loadtest.local`,
        mobile_number: `09${unique}1234`.slice(0, 11),
        password,
        confirm_password: password,
        customer_type_id: "{{regCustomerTypeId}}",
      }),
    },
    "POST /api/registrations/:id/reject": {
      family: "registration",
      writeClass: "C",
      actor: "sa",
      pathParams: { id: "{{probeRegistrationRejectId}}" },
      expect: [200],
      body: () => ({ reason: "load-test reject" }),
    },
    "POST /api/registrations/:id/approve": {
      family: "registration",
      writeClass: "C",
      actor: "sa",
      // Approve links the pending probe row (no customer_id ⇒ user only, the
      // row itself is swept by the lt<tag>_ prefix in cleanup).
      pathParams: { id: "{{probeRegistrationId}}" },
      expect: [200],
      // customer_mode=existing + an explicit customer id: the service refuses an
      // approval without a profile to link, and the new user is swept by prefix.
      // The seeded customer already has a linked user (409 CUSTOMER_LINK_TAKEN),
      // so the probe request is approved in "new profile" mode with a tagged
      // full_name — cleanup then removes the customer and the user it creates.
      body: (tag) => ({
        customer_mode: "new",
        customer: {
          full_name: `${tag}probe_reg_customer`,
          customer_type_id: "{{regCustomerTypeId}}",
          province: "تهران",
          county: "تهران",
        },
      }),
    },
    "POST /api/portal-requests/:id/approve": {
      family: "portalRequest",
      writeClass: "A",
      actor: "sa",
      // Applies a unit_create payload: the created unit carries the run tag and
      // leaves with the customer scope in cleanup.
      pathParams: { id: "{{probePortalApproveId}}" },
      expect: [200],
      body: () => ({}),
    },
    "POST /api/portal-requests/:id/reject": {
      family: "portalRequest",
      writeClass: "A",
      actor: "sa",
      pathParams: { id: "{{probePortalRejectId}}" },
      expect: [200],
      body: () => ({ reason: "load-test reject" }),
    },
  };
}
export const SPECS = Object.freeze({
  ...pass2ReviewQueueSpecs(),
  ...pass2RegistrationSettingsSpecs(),
  ...pass2DeleteProbeSpecs(),
  ...pass2PlacementChainSpecs(),
  ...pass2CustomerSpecs(),
  ...pass2WeeklySpecs(),
  ...dictionarySpecs(),
  ...farmChainSpecs(),
  ...pass2BatchOneSpecs(),
  ...pass2BatchTwoSpecs(),
  ...pass2BatchThreeSpecs(),
  ...pass2SessionsSpecs(),
  ...pass2UnitExpertsSpecs(),
  ...pass2VisitReportsSpecs(),
  ...pass2StaffUserSpecs(),
  ...pass2LoginDenialSpecs(),
  ...pass2PlacementStatusSpecs(),
  ...pass2FlockSpecs(),
  ...deniedSpecs(),
  ...pass2LogoutSpecs(),
  "POST /api/users/setup-admin": SETUP_ADMIN_SPEC,
});

// 12 upload-flagged routes: owned by 04-uploads.js (multipart + JSON variants).
// All 12 are executed since Batch 16: the OTP mobile-change confirmation stages
// its challenge rows in build-coverage-plan (the sandbox SMS host is unreachable,
// so the request route cannot mint one) and completes with OTP_TEST_CODE.
export const DELEGATED = Object.freeze({
  "POST /api/site-content/upload": "04-uploads.js",
  "POST /api/users/register": "04-uploads.js",
  "PUT /api/users/:id": "04-uploads.js",
  "POST /api/portal/profile/mobile/request": "04-uploads.js",
  "POST /api/portal/profile/mobile/confirm": "04-uploads.js",
  "POST /api/portal/documents": "04-uploads.js",
  "DELETE /api/portal/documents/:id": "04-uploads.js",
  "POST /api/portal/farm/requests": "04-uploads.js",
  "POST /api/portal/farm/requests/:id/cancel": "04-uploads.js",
  "PATCH /api/portal/profile": "04-uploads.js",
  "POST /api/visit-reports": "04-uploads.js",
  "PUT /api/visit-reports/:id": "04-uploads.js",
});

// Pass-2 backlog, declared per module so a typo can never turn into silence.
export const PENDING_MODULES = Object.freeze({
  siteContentRoutes: "pass 2 — site-content text writes (+1 upload in 04)",
  suggestionRoutes: "pass 2 — customer-scoped suggestion chain",
  releaseNoteRoutes: "pass 2 — admin release notes + items/views",
  customerRegistrationRoutes: "pass 2 — customer registration lifecycle (1 class D)",
  registrationRoutes: "pass 2 — registration approval queue",
  userRoutes: "pass 2 — staff user admin (2 class D, 2 uploads in 04)",
  presenceRoutes: "pass 2 — expert presence toggles",
  sessionRoutes: "pass 2 — session revoke/close probes",
  settingsRoutes: "pass 2 — app settings update",
  unitRoutes: "pass 2 — scratch unit chain",
  hallRoutes: "pass 2 — scratch hall chain",
  hallPhysicalInfoRoutes: "pass 2 — hall physical info upsert/delete",
  hallSystemRoutes: "pass 2 — hall systems upsert/delete",
  hallWaterFeedRoutes: "pass 2 — hall water/feed upsert/delete",
  hallHygieneRoutes: "pass 2 — hall hygiene upsert/delete",
  chickPlacementRoutes: "pass 2 — scratch placement chain",
  flockRoutes: "pass 2 — scratch flock chain",
  weeklyRoutes: "pass 2 — weekly management writes",
  breedStandardRoutes: "pass 2 — breed weight standards",
  visitReportRoutes: "pass 2 — visit report status/delete (2 uploads in 04)",
  dashboardRoutes: "pass 2 — dashboard toggles (its class D is covered here)",
  bookmarkRoutes: "pass 2 — staff/customer bookmarks",
  flockCompletionRoutes: "pass 2 — flock completion chain",
  portalRoutes: "all 7 routes are upload-flagged → 04-uploads.js",
  portalRequestRoutes: "pass 2 — portal request approve/reject",
});
